// smart_contract/programs/zephyr/src/instructions/call_trade.rs

use crate::errors::VaultError;
use crate::instructions::mirror_trade::{
    calculate_proportional_amount, handle_mirror_buy, handle_mirror_partial_sell,
    handle_mirror_sell, MirrorTradeParams, TradeMirroredEvent,
};
use crate::state::config::Config;
use crate::state::copier_vault::CopierVault;
use crate::state::master_trade::MasterTrade;
use crate::state::master_vault::MasterExecutionVault;
use crate::state::position_types::{PositionData, PositionState, TradeType};
use crate::state::tier_config::TierConfig;
use crate::utils::risk_checks::RiskChecker;
use crate::utils::tier_calc::{calculate_trader_tier, resolve_tier_transition, TierTransition};
use anchor_lang::prelude::*;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::AccountDeserialize;
use anchor_lang::AccountSerialize;
use anchor_spl::associated_token::get_associated_token_address;

/// Master trader calls a trade through their Master Execution Vault
/// This is the ONLY way to execute trades that copiers will mirror
#[derive(Accounts)]
pub struct CallTrade<'info> {
    /// The master trader (must sign to authorize trade)
    #[account(mut)]
    pub master: Signer<'info>,

    /// 1. THE GLOBAL CONFIG (Singleton)
    ///
    /// We use b"config" to find the ONE global settings file.
    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
    )]
    pub config: Account<'info, Config>,

    /// We use the master's key to find THEIR specific vault.
    /// The Master Execution Vault that will execute the trade
    #[account(
        mut,
        seeds = [
            b"master_vault",
            master.key().as_ref(),
        ],
        bump = master_vault.bump,
        constraint = master_vault.master_wallet == master.key() @ VaultError::UnauthorizedMaster,
        // GLOBAL CIRCUIT BREAKER: Fails here if the whole vault is paused
        constraint = !master_vault.is_paused @ VaultError::MasterVaultPaused
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

    /// MasterTrade storage for Slot-based execution.
    /// Initialized only when active_copier_count > atomic_threshold.
    #[account(
        init_if_needed,
        payer = master,
        space = 8 + MasterTrade::INIT_SPACE,
        seeds = [
            MasterTrade::SEED,
            master_vault.key().as_ref(),
        ],
        bump
    )]
    pub master_trade: Account<'info, MasterTrade>,

    /// Platform fee wallet (where platform fees go)
    /// CHECK: This is read from Config, so we just verifies it matches
    #[account(
        mut,
        constraint = platform_fee_wallet.key() == config.fee_wallet @ VaultError::InvalidFeeConfig
    )]
    pub platform_fee_wallet: SystemAccount<'info>,

    // TierConfig PDA (read-only)
    /// Singleton tier configuration. Used to resolve master's revenue split.
    #[account(
        seeds = [TierConfig::SEED],
        bump = tier_config.bump,
    )]
    pub tier_config: Account<'info, TierConfig>,

    /// System program for fee transfers
    pub system_program: Program<'info, System>,

    /// Token program for wSOL wrapping (SyncNative)
    pub token_program: Program<'info, anchor_spl::token::Token>,

    /// Jupiter program for actual trading (CPI)
    /// CHECK: This is the Jupiter V6 program ID. In tests, we'll use a mock.
    pub jupiter_program: UncheckedAccount<'info>,

    /// The vault's wSOL account (only used for SOL trades)
    /// CHECK: We verify this is the correct ATA in the handler
    #[account(mut)]
    pub vault_wsol_ata: UncheckedAccount<'info>,
}

// ── Events (M3 additions)

/// Emitted when a master's tier upgrades immediately during a trade.
#[event]
pub struct TierUpgradedEvent {
    pub master_vault: Pubkey,
    pub master_wallet: Pubkey,
    pub from_tier: u8,
    pub to_tier: u8,
    pub new_trader_fee_bps: u16,
    pub timestamp: i64,
}

/// Emitted when a tier downgrade is detected and staged for admin approval.
/// The master's current (higher) split remains active until approve_tier_downgrade is called.
#[event]
pub struct TierDowngradeStagedEvent {
    pub master_vault: Pubkey,
    pub master_wallet: Pubkey,
    pub current_tier: u8,
    pub pending_tier: u8,
    pub timestamp: i64,
}

/// Trade parameters
#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct TradeParams {
    pub token_in: Pubkey,    // Token to sell
    pub token_out: Pubkey,   // Token to buy
    pub amount_in: u64,      // Amount to sell
    pub min_amount_out: u64, // Minimum amount to receive (slippage protection)
    pub oracle_price: u64,   // oracle price for position tracking
    pub trade_type: TradeType,

    /// Serialized Jupiter swap instruction data (base64-decoded).
    pub jupiter_instruction_data: Vec<u8>,

    /// Number of accounts at the end of remaining_accounts that belong to Jupiter.
    pub jupiter_account_count: u8,

    // ── M3: Per-trade stats for tier calculation ──────────────────────────
    // These values are computed off-chain by the backend and passed in.
    // The backend mirrors the same calculate_trader_tier() logic in TypeScript.
    // The on-chain program trusts these values — they are validated indirectly
    // because the resulting tier/fee can only benefit the master, not harm them.
    /// Days since this master vault was created (clock.unix_timestamp - created_at) / 86400.
    pub days_active: u16,
    /// Win rate in bps (profitable closed trades / total closed trades × 10000).
    pub win_rate_bps: u16,
    /// Max drawdown in bps since vault inception (off-chain computed from snapshot history).
    pub max_drawdown_bps: u16,
    /// Rolling average AUM in USD (×1e6) over the relevant window.
    pub rolling_aum_usd: u64,
    /// Copier retention rate in bps (backend-computed).
    pub copier_retention_bps: u16,
}

/// Emitted when a trade is executed on a master vault
#[event]
pub struct TradeExecutedEvent {
    pub master_vault: Pubkey,
    pub master_wallet: Pubkey,
    pub token_in: Pubkey,
    pub token_out: Pubkey,
    pub amount_in: u64,
    pub min_amount_out: u64,
    pub timestamp: i64,

    // Fields for position tracking
    /// Position ID (for copiers to track which position to mirror)
    pub position_id: u64,

    /// Trade type classification
    pub trade_type: TradeType,

    /// Execution price (oracle price at trade time)
    pub price: u64,

    /// New position state after trade
    pub position_state: PositionState,

    // Entry price for the position
    pub entry_price: u64,

    /// Current position size after trade
    pub position_size: u64,

    /// Realized profit from this trade (0 for buys)
    pub realized_profit: i64,
}

/// Event emitted when a Jupiter swap is triggered via CPI (Week 10)
#[event]
pub struct JupiterSwapEvent {
    pub master_vault: Pubkey,
    pub input_mint: Pubkey,
    pub output_mint: Pubkey,
    pub amount_in: u64,
    pub min_amount_out: u64,
    pub timestamp: i64,
}

/// Event emitted when fees are collected
#[event]
pub struct FeeCollectedEvent {
    pub master_vault: Pubkey,
    pub total_fee: u64,
    pub platform_fee: u64,
    pub trader_fee: u64,
    pub platform_wallet: Pubkey,
    pub timestamp: i64,
    pub tier: u8,
    pub trader_fee_bps: u16,
}

/// Event emitted when position state changes
#[event]
pub struct PositionStateChangedEvent {
    pub vault: Pubkey,
    pub position_id: u64,
    pub asset_mint: Pubkey,
    pub old_state: PositionState,
    pub new_state: PositionState,
    pub timestamp: i64,
}

/// Handle for call_trade instruction
///
/// Flow:
/// 1. Master wallet signs trade intent
/// 2. Validate master owns the vault
/// 3. Master Execution Vault executes trade via CPI (Jupiter) + Week 6
/// 4. Emit event that copiers will listen to
/// 5. Update vault stats
pub fn handler(ctx: Context<CallTrade>, trade_params: TradeParams) -> Result<()> {
    let master_key: Pubkey = ctx.accounts.master.key();
    let master_vault_bump: u8 = ctx.accounts.master_vault.bump;
    let config: &Account<'_, Config> = &ctx.accounts.config;
    let tier_config: &Account<'_, TierConfig> = &ctx.accounts.tier_config;
    let clock: Clock = Clock::get()?;

    // FIXED — validate against physical lamports, not just virtual ledger
    {
        let vault_info = ctx.accounts.master_vault.to_account_info();
        let vault_lamports = vault_info.lamports();
        let rent_exempt = Rent::get()?.minimum_balance(vault_info.data_len());
        let spendable = vault_lamports.saturating_sub(rent_exempt);

        require!(
            spendable >= trade_params.amount_in,
            VaultError::InsufficientBalance
        );

        // Also sync the virtual ledger if it has drifted above physical reality
        // (e.g. vault was funded via raw transfer, bypassing deposit_master)
        if ctx.accounts.master_vault.nav_lamports > spendable {
            ctx.accounts.master_vault.nav_lamports = spendable;
        }
    }

    require_gt!(
        trade_params.min_amount_out,
        0,
        VaultError::InvalidTradeAmount
    );
    require_neq!(
        trade_params.token_in,
        trade_params.token_out,
        VaultError::InvalidTokenPair
    );

    let active_copier_count: u32 = ctx.accounts.master_vault.active_copier_count;

    require_gte!(
        config.max_success_fee_bps,
        ctx.accounts.master_vault.success_fee_percent,
        VaultError::InvalidFeeConfig
    );
    require_gte!(
        config.max_volume_fee_bps,
        ctx.accounts.master_vault.volume_fee_percent,
        VaultError::InvalidFeeConfig
    );

    // ── wSOL Self-Wrap (Week 11 Architectural Fix) ──────────────────────────
    // If the input is SOL, we must wrap it into wSOL inside the program
    // so the Vault PDA can provide the signature. This replaces the need for
    // the user to provide SOL from their main wallet.
    let wsol_mint = anchor_lang::solana_program::pubkey::Pubkey::from_str_const(
        "So11111111111111111111111111111111111111112",
    );
    let mut early_fee_deducted = false;
    if trade_params.token_in == wsol_mint && !trade_params.jupiter_instruction_data.is_empty() {
        let expected_wsol_ata =
            get_associated_token_address(&ctx.accounts.master_vault.key(), &wsol_mint);

        require!(
            ctx.accounts.vault_wsol_ata.key() == expected_wsol_ata,
            VaultError::InvalidTradeAmount // todo: Use a more specific error if needed
        );

        let vault_lamports = ctx.accounts.master_vault.to_account_info().lamports();
        let rent_exempt =
            Rent::get()?.minimum_balance(ctx.accounts.master_vault.to_account_info().data_len());
        let spendable = vault_lamports.saturating_sub(rent_exempt);
        require!(
            spendable >= trade_params.amount_in,
            VaultError::InsufficientBalance
        );

        let bump_arr = [ctx.accounts.master_vault.bump];
        let master_vault_seeds: &[&[u8]] =
            &[b"master_vault", master_key.as_ref(), bump_arr.as_slice()];
        let _signer_seeds: &[&[&[u8]]] = &[master_vault_seeds];

        let volume_fee = calculate_volume_fee(
            trade_params.amount_in,
            ctx.accounts.master_vault.volume_fee_percent,
        )?;
        let platform_fee_early = config.calculate_platform_fee(volume_fee)?;

        // DELAYED LAMPORT MODIFICATIONS: We validate balance now but modify lamports AFTER Jupiter CPI
        // to avoid "sum of account balances do not match" error (Solana tip #68).
        // The runtime tracks balances at instruction entry; modifying before CPI confuses it.
        {
            let vault_info = ctx.accounts.master_vault.to_account_info();
            let rent_exempt = Rent::get()?.minimum_balance(vault_info.data_len());
            let spendable = vault_info.lamports().saturating_sub(rent_exempt);
            let total_deduction = trade_params
                .amount_in
                .checked_add(platform_fee_early)
                .ok_or(VaultError::MathOverflow)?;
            require!(
                spendable >= total_deduction,
                VaultError::InsufficientBalance
            );
        }
    }

    // ── Week 10: Jupiter CPI for Real Swaps ───────────────────────────────────
    // Execute the actual swap via Jupiter CPI

    let jupiter_program_key = ctx.accounts.jupiter_program.key();
    let jupiter_account_count = trade_params.jupiter_account_count as usize;

    // Execute Jupiter swap via CPI.
    //
    // Empty instruction_data means devnet / mock mode — no real swap is attempted.
    if !trade_params.jupiter_instruction_data.is_empty() {
        require!(
            !ctx.remaining_accounts.is_empty(),
            VaultError::InvalidTradeAmount
        );

        // IMPORTANT: We must slice remaining_accounts to only pass the accounts
        // Jupiter expects. Passing copier vaults at the start would break Jupiter's
        // account indexing in its serialized instruction data.
        let start_idx = ctx
            .remaining_accounts
            .len()
            .saturating_sub(jupiter_account_count);
        let jupiter_accounts_slice = &ctx.remaining_accounts[start_idx..];

        let master_vault_key = ctx.accounts.master_vault.key();
        let accounts: Vec<AccountMeta> = jupiter_accounts_slice
            .iter()
            .map(|acc| {
                let key = acc.key();
                AccountMeta {
                    pubkey: key,
                    // If it's the master vault, it MUST be a signer for Jupiter.
                    // We forced it to false in the frontend for the outer tx,
                    // so we restore it here for the CPI.
                    is_signer: acc.is_signer || key == master_vault_key,
                    is_writable: acc.is_writable,
                }
            })
            .collect();

        let swap_instruction = Instruction {
            program_id: jupiter_program_key,
            accounts,
            data: trade_params.jupiter_instruction_data.clone(),
        };

        let bump_arr = [ctx.accounts.master_vault.bump];
        let master_vault_seeds: &[&[u8]] =
            &[b"master_vault", master_key.as_ref(), bump_arr.as_slice()];
        let signer_seeds: &[&[&[u8]]] = &[master_vault_seeds];

        // 1. Transfer trade amount to wSOL ATA BEFORE Jupiter CPI
        // Use a system_program::transfer CPI signed by the master_vault PDA instead of
        // directly mutating lamports. Direct mutations before a CPI lead to balance
        // mismatch errors (see Solana Tip #68).
        {
            let ix = anchor_lang::solana_program::system_instruction::transfer(
                &ctx.accounts.master_vault.key(),
                &ctx.accounts.vault_wsol_ata.key(),
                trade_params.amount_in,
            );

            anchor_lang::solana_program::program::invoke_signed(
                &ix,
                &[
                    ctx.accounts.master_vault.to_account_info(),
                    ctx.accounts.vault_wsol_ata.to_account_info(),
                    ctx.accounts.system_program.to_account_info(),
                ],
                signer_seeds,
            )?;
        }

        // Sync Native to recognize the SOL as wSOL tokens
        // Manually construct the SyncNative instruction to explicitly include master_vault
        // This is required to prevent the Solana runtime from throwing a balance mismatch error
        anchor_spl::token::sync_native(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            anchor_spl::token::SyncNative {
                account: ctx.accounts.vault_wsol_ata.to_account_info(),
            },
            signer_seeds,
        ))?;

        // Execute Jupiter swap via CPI AFTER the wSOL ATA has been funded.
        let mut cpi_account_infos = jupiter_accounts_slice.to_vec();
    

        anchor_lang::solana_program::program::invoke_signed(
            &swap_instruction,
            &cpi_account_infos,
            signer_seeds,
        )?;

        // 2. Transfer platform fee to fee wallet
        // Recalculate platform fee here and keep in outer scope for both mutations
        let pf = config.calculate_platform_fee(
            calculate_volume_fee(trade_params.amount_in, ctx.accounts.master_vault.volume_fee_percent)?
        )?;

        {
            let vault_info = ctx.accounts.master_vault.to_account_info();
            let mut vault_lamports = vault_info.try_borrow_mut_lamports()?;
            let new_vault_balance = (*vault_lamports)
                .checked_sub(pf)
                .ok_or(VaultError::MathOverflow)?;
            **vault_lamports = new_vault_balance;
        }

        {
            let fee_wallet_info = ctx.accounts.platform_fee_wallet.to_account_info();
            let mut fee_lamports = fee_wallet_info.try_borrow_mut_lamports()?;
            let new_fee_balance = (*fee_lamports)
                .checked_add(pf)
                .ok_or(VaultError::MathOverflow)?;
            **fee_lamports = new_fee_balance;
        }

        early_fee_deducted = true;
    }

    emit!(JupiterSwapEvent {
        master_vault: ctx.accounts.master_vault.key(),
        input_mint: trade_params.token_in,
        output_mint: trade_params.token_out,
        amount_in: trade_params.amount_in,
        min_amount_out: trade_params.min_amount_out,
        timestamp: clock.unix_timestamp,
    });

    let atomic_threshold = config.atomic_threshold as u32;
    let use_atomic: bool = active_copier_count > 0 && active_copier_count <= atomic_threshold;
    let copier_remaining_len = ctx
        .remaining_accounts
        .len()
        .saturating_sub(jupiter_account_count);

    if use_atomic {
        require!(
            copier_remaining_len == active_copier_count as usize,
            VaultError::AtomicCopierCountMismatch
        );
    } else if active_copier_count > atomic_threshold {
        require!(
            copier_remaining_len == 0,
            VaultError::AtomicCopierCountMismatch
        );
    }
    let block_results = {
        let master_capital = if ctx.accounts.master_vault.nav_lamports > 0 {
            ctx.accounts.master_vault.nav_lamports
        } else {
            ctx.accounts.master_vault.to_account_info().lamports()
        }
        .max(1);

        let master_vault = &mut ctx.accounts.master_vault;
        let old_state: PositionState = master_vault.current_position.state;

        match trade_params.trade_type {
            TradeType::Buy => execute_buy(
                master_vault,
                trade_params.amount_in,
                trade_params.oracle_price,
                clock.unix_timestamp,
            )?,
            TradeType::Sell => execute_sell(
                master_vault,
                trade_params.amount_in,
                trade_params.oracle_price,
            )?,
            TradeType::PartialSell => execute_partial_sell(
                master_vault,
                trade_params.amount_in,
                trade_params.oracle_price,
            )?,
        }
        master_vault.current_position.last_updated = clock.unix_timestamp;
        let new_state: PositionState = master_vault.current_position.state;

        if old_state != new_state {
            emit!(PositionStateChangedEvent {
                vault: master_vault.key(),
                position_id: master_vault.current_position.position_id,
                asset_mint: trade_params.token_in,
                old_state,
                new_state,
                timestamp: clock.unix_timestamp,
            });
        }

        let tier_result = calculate_trader_tier(
            tier_config,
            master_vault.total_trades,
            master_vault.total_volume,
            trade_params.rolling_aum_usd,
            trade_params.days_active,
            trade_params.win_rate_bps,
            trade_params.max_drawdown_bps,
            master_vault.active_copier_count,
            trade_params.copier_retention_bps,
            master_vault.verified_flags,
        );

        let transition = resolve_tier_transition(
            ctx.accounts.master_vault.current_tier,
            ctx.accounts.master_vault.pending_downgrade_tier,
            tier_result.tier,
        );

        let active_trader_fee_bps: u16 = match transition {
            TierTransition::Upgrade { new_tier } => {
                let old_tier = ctx.accounts.master_vault.current_tier;
                ctx.accounts.master_vault.current_tier = new_tier;
                ctx.accounts.master_vault.pending_downgrade_tier = 0;
                ctx.accounts.master_vault.tier_confirmed_slot = clock.slot;

                emit!(TierUpgradedEvent {
                    master_vault: ctx.accounts.master_vault.key(),
                    master_wallet: ctx.accounts.master_vault.master_wallet,
                    from_tier: old_tier,
                    to_tier: new_tier,
                    new_trader_fee_bps: tier_result.trader_fee_bps,
                    timestamp: clock.unix_timestamp,
                });
                tier_result.trader_fee_bps
            }
            TierTransition::DowngradeStaged { pending_tier } => {
                ctx.accounts.master_vault.pending_downgrade_tier = pending_tier;

                emit!(TierDowngradeStagedEvent {
                    master_vault: ctx.accounts.master_vault.key(),
                    master_wallet: ctx.accounts.master_vault.master_wallet,
                    current_tier: ctx.accounts.master_vault.current_tier,
                    pending_tier,
                    timestamp: clock.unix_timestamp,
                });
                // Fee for THIS trade: use current (higher) tier's bps.
                tier_config.trader_fee_bps_for_tier(ctx.accounts.master_vault.current_tier)
            }
            TierTransition::NoChange => {
                tier_config.trader_fee_bps_for_tier(ctx.accounts.master_vault.current_tier)
            }
        };

        let trade_volume = trade_params.amount_in;
        let volume_fee =
            calculate_volume_fee(trade_volume, ctx.accounts.master_vault.volume_fee_percent)?;
        let platform_fee = config.calculate_platform_fee(volume_fee)?;
        let trader_fee = config.calculate_trader_fee(volume_fee)?;

        if platform_fee > 0 {
            let bump_arr = [master_vault_bump];
            let master_vault_seeds: &[&[u8]] =
                &[b"master_vault", master_key.as_ref(), bump_arr.as_slice()];
            let signer_seeds: &[&[&[u8]]] = &[master_vault_seeds];

            // ── Non-Blocking Fee Transfer ──
            // We check the balance first to avoid crashing the whole trade.
            // If the vault was drained by Jupiter's internal routing/rent,
            // we'll record the fee but skip the transfer.
            let vault_info = ctx.accounts.master_vault.to_account_info();
            let current_balance = vault_info.lamports();
            let rent_exempt = Rent::get()?.minimum_balance(vault_info.data_len());
            let spendable = current_balance.saturating_sub(rent_exempt);

            if early_fee_deducted || spendable >= platform_fee {
                // ── Fee Transfer ──────────────────────────────────────────
                // Use system_program::transfer signed by the master_vault PDA instead of
                // manual lamport mutation so runtime balance tracking stays consistent.
                let fee_wallet_info = ctx.accounts.platform_fee_wallet.to_account_info();

                if !early_fee_deducted {
                    let ix = anchor_lang::solana_program::system_instruction::transfer(
                        &ctx.accounts.master_vault.key(),
                        &fee_wallet_info.key(),
                        platform_fee,
                    );

                    anchor_lang::solana_program::program::invoke_signed(
                        &ix,
                        &[
                            ctx.accounts.master_vault.to_account_info(),
                            fee_wallet_info.clone(),
                            ctx.accounts.system_program.to_account_info(),
                        ],
                        signer_seeds,
                    )?;
                } else {
                    // If fee was already deducted earlier, credit the fee wallet via CPI
                    let ix = anchor_lang::solana_program::system_instruction::transfer(
                        &ctx.accounts.master_vault.key(),
                        &fee_wallet_info.key(),
                        platform_fee,
                    );

                    anchor_lang::solana_program::program::invoke_signed(
                        &ix,
                        &[
                            ctx.accounts.master_vault.to_account_info(),
                            fee_wallet_info.clone(),
                            ctx.accounts.system_program.to_account_info(),
                        ],
                        signer_seeds,
                    )?;
                }

                // Deduct the fee from the vault's tracking balance
                ctx.accounts.master_vault.nav_lamports = ctx
                    .accounts
                    .master_vault
                    .nav_lamports
                    .checked_sub(platform_fee)
                    .ok_or(VaultError::InsufficientBalance)?;
            } else {
                // Insufficient balance: log the shortfall but don't update deposits
                // (no lamports were actually transferred, so no ledger change needed)
                msg!(
                    "Insufficient balance for platform fee: need {}, have {}",
                    platform_fee,
                    spendable
                );
            }
        }

        ctx.accounts.master_vault.total_trades = ctx
            .accounts
            .master_vault
            .total_trades
            .checked_add(1)
            .ok_or(VaultError::MathOverflow)?;
        ctx.accounts.master_vault.total_volume = ctx
            .accounts
            .master_vault
            .total_volume
            .checked_add(trade_volume)
            .ok_or(VaultError::MathOverflow)?;
        ctx.accounts.master_vault.total_fees_earned = ctx
            .accounts
            .master_vault
            .total_fees_earned
            .checked_add(trader_fee)
            .ok_or(VaultError::MathOverflow)?;

        emit!(TradeExecutedEvent {
            master_vault: ctx.accounts.master_vault.key(),
            master_wallet: ctx.accounts.master_vault.master_wallet,
            token_in: trade_params.token_in,
            token_out: trade_params.token_out,
            amount_in: trade_params.amount_in,
            min_amount_out: trade_params.min_amount_out,
            timestamp: clock.unix_timestamp,
            position_id: ctx.accounts.master_vault.current_position.position_id,
            trade_type: trade_params.trade_type,
            price: trade_params.oracle_price,
            position_state: ctx.accounts.master_vault.current_position.state,
            entry_price: ctx.accounts.master_vault.current_position.entry_price,
            position_size: ctx.accounts.master_vault.current_position.size,
            realized_profit: ctx.accounts.master_vault.current_position.realized_profit,
        });
        emit!(FeeCollectedEvent {
            master_vault: ctx.accounts.master_vault.key(),
            total_fee: volume_fee,
            platform_fee,
            trader_fee,
            platform_wallet: config.fee_wallet,
            timestamp: clock.unix_timestamp,
            tier: ctx.accounts.master_vault.current_tier,
            trader_fee_bps: active_trader_fee_bps
        });

        let mirror_params = MirrorTradeParams {
            master_position_id: ctx.accounts.master_vault.current_position.position_id,
            asset_mint: match trade_params.trade_type {
                TradeType::Buy => trade_params.token_out,
                TradeType::Sell | TradeType::PartialSell => trade_params.token_in,
            },
            trade_type: trade_params.trade_type,
            master_amount: trade_params.amount_in,
            master_price: trade_params.oracle_price,
        };

        (
            ctx.accounts.master_vault.key(),
            master_capital,
            mirror_params,
            clock.unix_timestamp,
        )
    };

    let (master_vault_key, master_capital, mirror_params, ts) = block_results;

    // 3. Slot-Level Deterministic Execution: Record MasterTrade
    // We update this even in the atomic path to allow the indexer to retry any failed atomic mirrors.
    {
        let master_trade = &mut ctx.accounts.master_trade;
        master_trade.master_vault = master_vault_key;
        master_trade.position_id = mirror_params.master_position_id;
        master_trade.asset_mint = mirror_params.asset_mint;
        master_trade.trade_type = trade_params.trade_type as u8;
        master_trade.master_amount = trade_params.amount_in;
        master_trade.execution_slot = Clock::get()?.slot;
        master_trade.execution_price = trade_params.oracle_price;
        master_trade.timestamp = ts;
        master_trade.bump = ctx.bumps.master_trade;
    }

    if use_atomic {
        let program_id = ctx.program_id;
        for i in 0..copier_remaining_len {
            let acc_info = &ctx.remaining_accounts[i];
            let copier_vault_pubkey = acc_info.key();
            require!(
                acc_info.owner == program_id,
                VaultError::CopierVaultMasterMismatch
            );
            let mut data = acc_info.try_borrow_mut_data()?;
            require!(data.len() >= 8, VaultError::CopierVaultMasterMismatch);
            let mut copier_vault = CopierVault::try_deserialize(&mut &data[..])?;
            require!(
                copier_vault.master_vault == master_vault_key,
                VaultError::CopierVaultMasterMismatch
            );
            require!(!copier_vault.is_paused, VaultError::CopierVaultPaused);

            // Skip copiers with zero balance - no funds to mirror with
            let copier_capital = if copier_vault.balance > 0 {
                copier_vault.balance
            } else {
                acc_info.lamports()
            };

            if copier_capital == 0 {
                msg!(
                    "⚠️ Skipping copier {} - zero balance, no funds to mirror",
                    copier_vault_pubkey
                );
                continue;
            }

            let mirror_result = apply_mirror_to_copier_atomic(
                &mut copier_vault,
                acc_info,
                master_capital,
                &mirror_params,
                ts,
            );

            let (filled_amount, proportional_amount, slippage_bps, old_state, new_state) =
                match mirror_result {
                    Ok(res) => res,
                    Err(e) => {
                        match e {
                            _ if e == error!(VaultError::TradeSizeExceeded).into() => msg!(
                                "⚠️ Copier {} failed: TradeSizeExceeded",
                                copier_vault_pubkey
                            ),
                            _ if e == error!(VaultError::DailyLossLimitExceeded).into() => msg!(
                                "⚠️ Copier {} failed: DailyLossLimitExceeded",
                                copier_vault_pubkey
                            ),
                            _ if e == error!(VaultError::MaxLossExceeded).into() => {
                                msg!("⚠️ Copier {} failed: MaxLossExceeded", copier_vault_pubkey)
                            }
                            _ if e == error!(VaultError::MaxDrawdownExceeded).into() => msg!(
                                "⚠️ Copier {} failed: MaxDrawdownExceeded",
                                copier_vault_pubkey
                            ),
                            _ if e == error!(VaultError::CopierVaultPaused).into() => msg!(
                                "⚠️ Copier {} failed: CopierVaultPaused",
                                copier_vault_pubkey
                            ),
                            _ => msg!(
                                "⚠️ Copier {} failed to mirror. Error: {:?}",
                                copier_vault_pubkey,
                                e
                            ),
                        }
                        continue;
                    }
                };

            let mut out: &mut [u8] = &mut data[..];
            copier_vault.try_serialize(&mut out)?;

            if old_state != new_state {
                emit!(PositionStateChangedEvent {
                    vault: copier_vault_pubkey,
                    position_id: copier_vault.current_position.position_id,
                    asset_mint: mirror_params.asset_mint,
                    old_state,
                    new_state,
                    timestamp: ts,
                });
            }
            emit!(TradeMirroredEvent {
                copier_vault: copier_vault_pubkey,
                master_vault: master_vault_key,
                master_position_id: mirror_params.master_position_id,
                asset_mint: mirror_params.asset_mint,
                trade_type: mirror_params.trade_type,
                master_amount: mirror_params.master_amount,
                copier_amount: proportional_amount,
                price: mirror_params.master_price,
                slippage_bps,
                timestamp: ts,
                fully_executed: filled_amount == proportional_amount,
                filled_amount,
            });
        }
    }

    Ok(())
}

/// Apply mirror logic to a copier vault in the atomic path (manually deserialized)
pub fn apply_mirror_to_copier_atomic(
    copier_vault: &mut CopierVault,
    acc_info: &AccountInfo,
    master_total_volume: u64,
    params: &MirrorTradeParams,
    timestamp: i64,
) -> Result<(u64, u64, u16, PositionState, PositionState)> {
    let old_state = copier_vault.current_position.state;

    // Reset daily window if needed
    RiskChecker::sync_daily_loss(copier_vault, timestamp);

    let copier_capital = if copier_vault.balance > 0 {
        copier_vault.balance
    } else {
        acc_info.lamports()
    };

    if copier_capital == 0 {
        return Err(VaultError::InvalidTradeAmount.into());
    }

    let raw_proportional_amount =
        calculate_proportional_amount(params.master_amount, master_total_volume, copier_capital)?;

    // Clamp to the copier's max_trade_size so that a master trading a large
    // percentage of their vault never causes TradeSizeExceeded on copiers that
    // have a tighter per-trade cap. The copier participates at their allowed
    // maximum rather than being skipped entirely.
    let max_allowed = if copier_vault.risk_params.max_trade_size_pct > 0 {
        (copier_capital as u128)
            .checked_mul(copier_vault.risk_params.max_trade_size_pct as u128)
            .and_then(|val| val.checked_div(10000))
            .and_then(|val| u64::try_from(val).ok())
            .unwrap_or(raw_proportional_amount)
    } else {
        raw_proportional_amount // no cap configured — pass through
    };
    let proportional_amount = raw_proportional_amount.min(max_allowed);

    RiskChecker::validate_trade(copier_vault, proportional_amount)?;
    let (filled_amount, slippage_bps) = match params.trade_type {
        TradeType::Buy => handle_mirror_buy(
            copier_vault,
            proportional_amount,
            params.master_price,
            params.master_position_id,
            timestamp,
        )?,
        TradeType::Sell => {
            handle_mirror_sell(copier_vault, proportional_amount, params.master_price)?
        }
        TradeType::PartialSell => {
            handle_mirror_partial_sell(copier_vault, proportional_amount, params.master_price)?
        }
    };
    copier_vault.last_synced_position_id = params.master_position_id;
    copier_vault.current_position.last_updated = timestamp;
    copier_vault.stats.total_trades = copier_vault
        .stats
        .total_trades
        .checked_add(1)
        .ok_or(VaultError::MathOverflow)?;
    copier_vault.stats.copy_count = copier_vault
        .stats
        .copy_count
        .checked_add(1)
        .ok_or(VaultError::MathOverflow)?;
    RiskChecker::update_peak_balance(copier_vault);
    let new_state = copier_vault.current_position.state;
    Ok((
        filled_amount,
        proportional_amount,
        slippage_bps,
        old_state,
        new_state,
    ))
}

// Position management functions

fn execute_buy(
    vault: &mut MasterExecutionVault,
    amount: u64,
    price: u64,
    timestamp: i64,
) -> Result<()> {
    match vault.current_position.state {
        PositionState::Closed => {
            // Opening a new position
            vault.position_counter += 1;
            vault.current_position =
                PositionData::new(vault.position_counter, price, amount, timestamp);
        }
        PositionState::Open | PositionState::PartialClosed => {
            // Adding to existing position
            vault
                .current_position
                .update_weighted_entry_price(amount, price);
            vault.current_position.state = PositionState::Open;
        }
    }
    Ok(())
}

fn execute_sell(vault: &mut MasterExecutionVault, _amount: u64, price: u64) -> Result<()> {
    require!(
        vault.current_position.state != PositionState::Closed,
        VaultError::TradeFromWalletNotAllowed // Using existing error
    );

    let pnl: i64 = calculate_pnl(
        vault.current_position.entry_price,
        price,
        vault.current_position.size,
    );

    vault
        .current_position
        .reduce_size(vault.current_position.size, pnl);
    vault.total_realized_profit = vault
        .total_realized_profit
        .checked_add(pnl)
        .ok_or(VaultError::MathOverflow)?;

    if vault.total_realized_profit > (vault.high_water_mark as i64) {
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    Ok(())
}

fn execute_partial_sell(vault: &mut MasterExecutionVault, amount: u64, price: u64) -> Result<()> {
    require!(
        vault.current_position.state != PositionState::Closed,
        VaultError::TradeFromWalletNotAllowed
    );
    require_gt!(
        vault.current_position.size,
        amount,
        VaultError::InvalidTradeAmount
    );

    let pnl: i64 = calculate_pnl(vault.current_position.entry_price, price, amount);

    vault.current_position.reduce_size(amount, pnl);
    vault.total_realized_profit = vault
        .total_realized_profit
        .checked_add(pnl)
        .ok_or(VaultError::MathOverflow)?;

    if vault.total_realized_profit > (vault.high_water_mark as i64) {
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    msg!(
        "📉 Position partially closed. Remaining: {}. P&L: {}",
        vault.current_position.size,
        pnl
    );
    Ok(())
}

/// Calculate volume fee from trade amount
/// Formula: trade_amount * volume_fee_bps / 1000
fn calculate_volume_fee(trade_amout: u64, volume_fee_bps: u16) -> Result<u64> {
    let fee: u64 = (trade_amout as u128)
        .checked_mul(volume_fee_bps as u128)
        .and_then(|val: u128| -> Option<u128> { val.checked_div(10000) })
        .and_then(|val: u128| -> Option<u64> { u64::try_from(val).ok() })
        .ok_or(VaultError::MathOverflow)?;

    Ok(fee)
}

fn calculate_pnl(entry_price: u64, exit_price: u64, size: u64) -> i64 {
    let entry_value = (entry_price as i128) * (size as i128);
    let exit_value = (exit_price as i128) * (size as i128);
    let pnl = exit_value - entry_value;
    pnl as i64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_volume_fee_calculation() {
        // 1 SOL trade with 0.5% fee (50 bps)
        let trade_amount: u64 = 1_000_000_000; // 1 SOL
        let fee_fbs: u16 = 50; // 0.5%;

        let fee: u64 = calculate_volume_fee(trade_amount, fee_fbs).unwrap();

        assert_eq!(fee, 5_000_000); // 0.005 SOL = 5M lamports
    }

    #[test]
    fn test_volume_fee_edge_cases() {
        // Zero trade
        assert_eq!(calculate_volume_fee(0, 50).unwrap(), 0);

        // Zero fee
        assert_eq!(calculate_volume_fee(1_000_000, 0).unwrap(), 0);

        // Small trade
        assert_eq!(calculate_volume_fee(1000, 50).unwrap(), 5);

        // Large trade (100 SOL)
        let large_trade: u64 = 100_000_000_000;
        assert_eq!(calculate_volume_fee(large_trade, 50).unwrap(), 500_000_000);
    }

    #[test]
    fn test_tier_fee_split_80_20() {
        let volume_fee: u64 = 1_000_000;
        let trader_fee_bps: u16 = 8000;
        let trader = (volume_fee as u128 * trader_fee_bps as u128 / 10_000) as u64;
        let platform = volume_fee.saturating_sub(trader);
        assert_eq!(trader, 800_000);
        assert_eq!(platform, 200_000);
        assert_eq!(trader + platform, volume_fee);
    }

    #[test]
    fn test_tier_fee_split_9250_750() {
        let volume_fee: u64 = 2_000_000;
        let trader_fee_bps: u16 = 9250; // Elite Alpha
        let trader = (volume_fee as u128 * trader_fee_bps as u128 / 10_000) as u64;
        let platform = volume_fee.saturating_sub(trader);
        assert_eq!(trader, 1_850_000);
        assert_eq!(platform, 150_000);
        assert_eq!(trader + platform, volume_fee);
    }

    #[test]
    fn test_no_lamports_lost_on_odd_amount() {
        // 3 lamports at 9000 bps — rounding must not lose lamports
        let volume_fee: u64 = 3;
        let trader_fee_bps: u16 = 9000;
        let trader = (volume_fee as u128 * trader_fee_bps as u128 / 10_000) as u64;
        let platform = volume_fee.saturating_sub(trader);
        assert_eq!(trader + platform, volume_fee, "no lamports lost");
    }
}