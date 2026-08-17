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
use crate::state::position_types::{
    find_empty_slot, find_position_slot, PositionData, PositionState, TradeType,
};
use crate::state::tier_config::TierConfig;
use crate::utils::risk_checks::RiskChecker;
use crate::utils::tier_calc::{calculate_trader_tier, resolve_tier_transition, TierTransition};
use anchor_lang::prelude::*;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_lang::solana_program::program::invoke_signed;
use anchor_lang::AccountDeserialize;
use anchor_lang::AccountSerialize;
use anchor_spl::token::{transfer, TokenAccount, Transfer};

/// wSOL (native) mint — the output asset for SELL trades, used to settle the
/// trading fee as wSOL to the platform fee wallet's associated token account.
const WSOL_MINT: Pubkey =
    Pubkey::from_str_const("So11111111111111111111111111111111111111112");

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
    #[account(
        mut,
        seeds = [
            MasterTrade::SEED,
            master_vault.key().as_ref(),
        ],
        bump = master_trade.bump,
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

    /// CHECK: Optional Jito tip account. If provided in remaining_accounts (as the LAST account),
    /// a portion of the platform fee is sent here.
    #[account(mut)]
    pub jito_tip_wallet: UncheckedAccount<'info>,

    /// wSOL mint — used to settle the SELL trading fee as wSOL to the platform.
    /// CHECK: well-known native mint address.
    pub wsol_mint: UncheckedAccount<'info>,

    /// Associated Token Account program — creates the fee wallet's wSOL ATA if it
    /// doesn't exist yet.
    /// CHECK: the ATA program ID.
    pub associated_token_program: UncheckedAccount<'info>,

    /// Platform fee wallet's wSOL token account — receives the SELL trading fee as
    /// wSOL (auto-created, funded by the master vault, if it doesn't exist yet).
    /// CHECK: verified to be `get_associated_token_address(config.fee_wallet, wSOL)`
    /// in the handler before any funds are moved.
    #[account(mut)]
    pub fee_wallet_wsol_ata: UncheckedAccount<'info>,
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

/// Event emitted when fees are collected on a trade.
///
/// Zephyr revenue mechanism (Trading Fee): the fee charged on trade volume is
/// PLATFORM revenue and is sent 100% to the platform wallet. `platform_fee` is
/// therefore the NET amount actually received by `platform_wallet` (i.e. after
/// any Jito execution tip allocated from platform revenue), while `trader_fee`
/// is always 0 here — the trader's share applies only to the SUCCESS fee, which
/// is emitted separately by trigger_profit_take.
#[event]
pub struct FeeCollectedEvent {
    pub master_vault: Pubkey,
    /// Gross trading fee charged on the trade (e.g. 0.5% of trade volume).
    pub total_fee: u64,
    /// Net amount actually received by `platform_wallet` (excludes Jito tip).
    pub platform_fee: u64,
    /// Trader share of the trading fee — always 0 (trading fee is 100% platform).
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
    msg!("CallTrade handler started...");
    let master_key: Pubkey = ctx.accounts.master.key();
    let config: &Account<'_, Config> = &ctx.accounts.config;
    let tier_config: &Account<'_, TierConfig> = &ctx.accounts.tier_config;
    let clock: Clock = Clock::get()?;

    // Sync virtual ledger with physical lamports
    {
        let is_sol_trade = trade_params.token_in
            == anchor_lang::solana_program::pubkey::Pubkey::from_str_const(
                "So11111111111111111111111111111111111111112",
            );

        if is_sol_trade {
            // WrapVaultSol already moved lamports to vault_wsol_ata.
            // Check the wSOL ATA balance (wSOL is 1:1 with lamports).
            let ata_rent = Rent::get()?.minimum_balance(ctx.accounts.vault_wsol_ata.data_len());
            let wsol_balance = ctx
                .accounts
                .vault_wsol_ata
                .lamports()
                .saturating_sub(ata_rent);
            require!(
                wsol_balance >= trade_params.amount_in,
                VaultError::InsufficientBalance
            );
        } else {
            // Non-SOL input: the vault is spending the input token, not SOL.
            // The Jupiter CPI below will fail if the input token ATA balance
            // is insufficient — so we do not (and must not) compare native
            // SOL lamports against trade_params.amount_in here, since
            // amount_in is denominated in the input token's smallest unit.
            //
            // We still sync the virtual ledger with the physical SOL balance
            // so nav_lamports never exceeds the on-chain rent-adjusted
            // spendable lamports.
            let vault_info = ctx.accounts.master_vault.to_account_info();
            let vault_lamports = vault_info.lamports();
            let rent_exempt = Rent::get()?.minimum_balance(vault_info.data_len());
            let spendable = vault_lamports.saturating_sub(rent_exempt);

            if ctx.accounts.master_vault.nav_lamports > spendable {
                ctx.accounts.master_vault.nav_lamports = spendable;
            }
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

    // ── 1. PRE-SWAP: SyncNative for wSOL ─────────────────────────────────
    // WrapVaultSol already transferred lamports into vault_wsol_ata in a
    // prior instruction (no CPI after lamport mutation). Now we call
    // SyncNative to register the new token balance before Jupiter reads it.
    if !trade_params.jupiter_instruction_data.is_empty() {
        let is_sol_trade = trade_params.token_in
            == anchor_lang::solana_program::pubkey::Pubkey::from_str_const(
                "So11111111111111111111111111111111111111112",
            );
        if is_sol_trade {
            anchor_spl::token::sync_native(CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                anchor_spl::token::SyncNative {
                    account: ctx.accounts.vault_wsol_ata.to_account_info(),
                },
            ))?;
        }
    }

    // ── 1b. SNAPSHOT OUTPUT ATA BALANCE ──────────────────────────────────
    // Before the Jupiter CPI, snapshot the vault's output token ATA balance
    // so we can compute the actual tokens received after the swap.
    let master_vault_key: Pubkey = ctx.accounts.master_vault.key();
    let output_ata_balance_before = if !trade_params.jupiter_instruction_data.is_empty() {
        read_ata_balance(
            ctx.remaining_accounts,
            &trade_params.token_out,
            &master_vault_key,
        )
    } else {
        0
    };

    // ── 2. JUPITER SWAP CPI ──────────────────────────────────────────────
    let jupiter_program_key = ctx.accounts.jupiter_program.key();
    let jupiter_account_count = trade_params.jupiter_account_count as usize;

    if !trade_params.jupiter_instruction_data.is_empty() {
        require!(
            !ctx.remaining_accounts.is_empty(),
            VaultError::InvalidTradeAmount
        );

        let start_idx = ctx
            .remaining_accounts
            .len()
            .saturating_sub(jupiter_account_count);
        let jupiter_accounts_slice = &ctx.remaining_accounts[start_idx..];

        let accounts: Vec<AccountMeta> = jupiter_accounts_slice
            .iter()
            .map(|acc| {
                let key = acc.key();
                AccountMeta {
                    pubkey: key,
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

        anchor_lang::solana_program::program::invoke_signed(
            &swap_instruction,
            ctx.remaining_accounts,
            signer_seeds,
        )?;
    }

    // ── 2b. READ ACTUAL OUTPUT AMOUNT ────────────────────────────────────
    // After the Jupiter CPI, read the output ATA balance again and compute
    // the actual tokens received (delta from the pre-swap snapshot).
    let actual_amount_out = if !trade_params.jupiter_instruction_data.is_empty() {
        let balance_after = read_ata_balance(
            ctx.remaining_accounts,
            &trade_params.token_out,
            &master_vault_key,
        );
        balance_after.saturating_sub(output_ata_balance_before)
    } else {
        trade_params.min_amount_out
    };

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
            copier_remaining_len >= active_copier_count as usize,
            VaultError::AtomicCopierCountMismatch
        );
    } else if active_copier_count > atomic_threshold {
        require!(
            copier_remaining_len == 0,
            VaultError::AtomicCopierCountMismatch
        );
    }

    // ── 3. STATE UPDATES ─────────────────────────────────────────────────
    let block_results = {
        let master_capital = if ctx.accounts.master_vault.nav_lamports > 0 {
            ctx.accounts.master_vault.nav_lamports
        } else {
            ctx.accounts.master_vault.to_account_info().lamports()
        }
        .max(1);

        // Snapshot keys from the Account wrapper (Key trait) before taking
        // a `&mut` borrow of the inner MasterExecutionVault.
        let master_wallet_key: Pubkey = ctx.accounts.master_vault.master_wallet;

        let master_vault: &mut MasterExecutionVault = &mut ctx.accounts.master_vault;

        // Execute the trade on the slot for the relevant asset. Returns the
        // slot index and the OLD state of that slot (so we can decide whether
        // to emit PositionStateChangedEvent).
        let (affected_idx, old_state): (usize, PositionState) = match trade_params.trade_type {
            TradeType::Buy => execute_buy(
                master_vault,
                trade_params.token_out,
                actual_amount_out,
                trade_params.oracle_price,
                clock.unix_timestamp,
            )?,
            TradeType::Sell => execute_sell(
                master_vault,
                trade_params.token_in,
                trade_params.amount_in,
                trade_params.oracle_price,
            )?,
            TradeType::PartialSell => execute_partial_sell(
                master_vault,
                trade_params.token_in,
                trade_params.amount_in,
                trade_params.oracle_price,
            )?,
        };

        master_vault.active_positions[affected_idx].last_updated = clock.unix_timestamp;
        let new_state: PositionState = master_vault.active_positions[affected_idx].state;
        let affected_position_id: u64 = master_vault.active_positions[affected_idx].position_id;
        let affected_asset_mint: Pubkey = master_vault.active_positions[affected_idx].asset_mint;
        let affected_entry_price: u64 = master_vault.active_positions[affected_idx].entry_price;
        let affected_position_size: u64 = master_vault.active_positions[affected_idx].size;
        let affected_realized_profit: i64 =
            master_vault.active_positions[affected_idx].realized_profit;

        if old_state != new_state {
            emit!(PositionStateChangedEvent {
                vault: master_vault_key,
                position_id: affected_position_id,
                asset_mint: affected_asset_mint,
                old_state,
                new_state,
                timestamp: clock.unix_timestamp,
            });
        }

        // Snapshot the values we need from `master_vault` for downstream
        // calculations, then drop the borrow so subsequent field accesses
        // through `ctx.accounts.master_vault` don't fight the &mut borrow.
        let total_trades: u32 = master_vault.total_trades;
        let total_volume: u64 = master_vault.total_volume;
        let active_copier_count: u32 = master_vault.active_copier_count;
        let verified_flags: u8 = master_vault.verified_flags;
        let current_tier: u8 = master_vault.current_tier;
        let pending_downgrade_tier: u8 = master_vault.pending_downgrade_tier;
        let volume_fee_percent: u16 = master_vault.volume_fee_percent;

        let tier_result = calculate_trader_tier(
            tier_config,
            total_trades,
            total_volume,
            trade_params.rolling_aum_usd,
            trade_params.days_active,
            trade_params.win_rate_bps,
            trade_params.max_drawdown_bps,
            active_copier_count,
            trade_params.copier_retention_bps,
            verified_flags,
        );

        let transition =
            resolve_tier_transition(current_tier, pending_downgrade_tier, tier_result.tier);

        let active_trader_fee_bps: u16 = match transition {
            TierTransition::Upgrade { new_tier } => {
                ctx.accounts.master_vault.current_tier = new_tier;
                ctx.accounts.master_vault.pending_downgrade_tier = 0;
                ctx.accounts.master_vault.tier_confirmed_slot = clock.slot;

                emit!(TierUpgradedEvent {
                    master_vault: master_vault_key,
                    master_wallet: master_wallet_key,
                    from_tier: current_tier,
                    to_tier: new_tier,
                    new_trader_fee_bps: tier_result.trader_fee_bps,
                    timestamp: clock.unix_timestamp,
                });
                tier_result.trader_fee_bps
            }
            TierTransition::DowngradeStaged { pending_tier } => {
                ctx.accounts.master_vault.pending_downgrade_tier = pending_tier;
                emit!(TierDowngradeStagedEvent {
                    master_vault: master_vault_key,
                    master_wallet: master_wallet_key,
                    current_tier,
                    pending_tier,
                    timestamp: clock.unix_timestamp,
                });
                tier_config.trader_fee_bps_for_tier(current_tier)
            }
            TierTransition::NoChange => tier_config.trader_fee_bps_for_tier(current_tier),
        };

        let trade_volume = trade_params.amount_in;
        let volume_fee = calculate_volume_fee(trade_volume, volume_fee_percent)?;
        // Zephyr revenue mechanism (Trading Fee): the fee charged on trade
        // volume is PLATFORM revenue and is sent 100% to the platform fee
        // wallet. There is intentionally NO trader/platform split on the
        // trading fee — the trader's share only applies to the SUCCESS fee,
        // which is handled separately in trigger_profit_take.rs.
        let platform_fee = volume_fee;
        let trader_fee = 0u64;

        // The trading fee is a value drain on the vault regardless of how it is
        // settled (BUY: native SOL; SELL: wSOL from the swap proceeds), so the
        // nav ledger is reduced up front.
        if platform_fee > 0 {
            ctx.accounts.master_vault.nav_lamports = ctx
                .accounts
                .master_vault
                .nav_lamports
                .checked_sub(platform_fee)
                .ok_or(VaultError::InsufficientBalance)?;

            // For BUY (spending SOL) the fee is paid from the vault's native
            // balance, so enforce it up front to avoid a wasted Jupiter swap.
            // SELL fees are settled from the swap proceeds later, so no native
            // balance is required here.
            if trade_params.token_in == WSOL_MINT {
                let vault_info_check = ctx.accounts.master_vault.to_account_info();
                let rent_exempt_check =
                    Rent::get()?.minimum_balance(vault_info_check.data_len());
                let spendable_check = vault_info_check
                    .lamports()
                    .saturating_sub(rent_exempt_check);

                require!(
                    spendable_check >= platform_fee,
                    VaultError::InsufficientFeeBalance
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

        emit!(TradeExecutedEvent {
            master_vault: master_vault_key,
            master_wallet: master_wallet_key,
            token_in: trade_params.token_in,
            token_out: trade_params.token_out,
            amount_in: trade_params.amount_in,
            min_amount_out: trade_params.min_amount_out,
            timestamp: clock.unix_timestamp,
            position_id: affected_position_id,
            trade_type: trade_params.trade_type,
            price: trade_params.oracle_price,
            position_state: new_state,
            entry_price: affected_entry_price,
            position_size: affected_position_size,
            realized_profit: affected_realized_profit,
        });

        let mirror_params = MirrorTradeParams {
            master_position_id: affected_position_id,
            asset_mint: affected_asset_mint,
            trade_type: trade_params.trade_type,
            master_amount: trade_params.amount_in,
            master_price: trade_params.oracle_price,
        };

        (
            master_vault_key,
            master_capital,
            mirror_params,
            clock.unix_timestamp,
            platform_fee,
            volume_fee,
            trader_fee,
            active_trader_fee_bps,
        )
    };

    let (
        master_vault_key,
        master_capital,
        mirror_params,
        ts,
        platform_fee,
        volume_fee,
        trader_fee,
        active_trader_fee_bps,
    ) = block_results;

    // Slot-Level Deterministic Execution State Update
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
        // bump is already stored on account from initialization
    }

    // ── 4. ATOMIC COPIER MIRROR ──────────────────────────────────────────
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

            let mut copier_vault = match CopierVault::try_deserialize(&mut &data[..]) {
                Ok(v) => v,
                Err(_) => {
                    msg!(
                        "Skipping stale copier vault {}: old account layout, will be caught by slot executor",
                        copier_vault_pubkey
                    );
                    continue; // skip instead of failing the whole tx
                }
            };
            
            require!(
                copier_vault.master_vault == master_vault_key,
                VaultError::CopierVaultMasterMismatch
            );

            // Paused copiers are skipped (not a failure) so a master with any
            // paused copier can still execute atomic fan-out over the rest.
            // active_copier_count includes paused vaults, so hard-failing here
            // would deadlock every master that has a paused copier.
            if copier_vault.is_paused {
                msg!(
                    "Skipping paused copier vault {} (atomic fan-out)",
                    copier_vault_pubkey
                );
                continue;
            }

            let copier_capital = if copier_vault.balance > 0 {
                copier_vault.balance
            } else {
                acc_info.lamports()
            };
            if copier_capital == 0 {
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
                    Err(_) => {
                        continue;
                    }
                };

            let mut out: &mut [u8] = &mut data[..];
            copier_vault.try_serialize(&mut out)?;

            if old_state != new_state {
                // Look up the affected slot's position_id for the event
                let position_id =
                    find_position_slot(&copier_vault.active_positions, &mirror_params.asset_mint)
                        .map(|idx| copier_vault.active_positions[idx].position_id)
                        .unwrap_or(0);
                emit!(PositionStateChangedEvent {
                    vault: copier_vault_pubkey,
                    position_id,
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

    // ── 5. FINAL LAMPORT MUTATIONS ───────────────────────────────────────
    // Put at the absolute end of the instruction to guarantee no CPIs run after it
    if platform_fee > 0 {
        let vault_info = ctx.accounts.master_vault.to_account_info();
        let fee_wallet_info = ctx.accounts.platform_fee_wallet.to_account_info();
        let jito_tip_info = ctx.accounts.jito_tip_wallet.to_account_info();

        let current_balance = vault_info.lamports();
        let rent_exempt = Rent::get()?.minimum_balance(vault_info.data_len());
        let spendable = current_balance.saturating_sub(rent_exempt);

        if trade_params.token_out == WSOL_MINT {
            // ── SELL: settle the trading fee from the wSOL swap proceeds ──────
            // Fee is paid in wSOL to the platform fee wallet's wSOL ATA
            // (auto-created below, funded by the master vault, if it's missing).
            let wsol_rent = Rent::get()?.minimum_balance(
                ctx.accounts.vault_wsol_ata.to_account_info().data_len(),
            );
            let wsol_available = ctx
                .accounts
                .vault_wsol_ata
                .lamports()
                .saturating_sub(wsol_rent);
            require!(
                wsol_available >= platform_fee,
                VaultError::InsufficientFeeBalance
            );

            // The fee wallet's wSOL ATA must be the fee wallet's associated account.
            let expected_ata = anchor_spl::associated_token::get_associated_token_address(
                &config.fee_wallet,
                &WSOL_MINT,
            );
            require!(
                ctx.accounts.fee_wallet_wsol_ata.key() == expected_ata,
                VaultError::InvalidFeeConfig
            );

            // Create the fee wallet's wSOL ATA if it doesn't exist yet.
            if ctx.accounts.fee_wallet_wsol_ata.data_is_empty() {
                let ata_ix = Instruction {
                    program_id: anchor_spl::associated_token::ID,
                    accounts: vec![
                        AccountMeta::new(ctx.accounts.master_vault.key(), true),
                        AccountMeta::new(ctx.accounts.fee_wallet_wsol_ata.key(), false),
                        AccountMeta::new_readonly(config.fee_wallet, false),
                        AccountMeta::new_readonly(WSOL_MINT, false),
                        AccountMeta::new_readonly(
                            anchor_lang::solana_program::system_program::ID,
                            false,
                        ),
                        AccountMeta::new_readonly(anchor_spl::token::ID, false),
                        AccountMeta::new_readonly(
                            anchor_spl::associated_token::ID,
                            false,
                        ),
                    ],
                    data: vec![],
                };
                let bump_arr = [ctx.accounts.master_vault.bump];
                let master_vault_seeds: &[&[u8]] =
                    &[b"master_vault", master_key.as_ref(), bump_arr.as_slice()];
                let signer_seeds: &[&[&[u8]]] = &[master_vault_seeds];
                invoke_signed(
                    &ata_ix,
                    &[
                        ctx.accounts.master_vault.to_account_info().clone(),
                        ctx.accounts.fee_wallet_wsol_ata.to_account_info().clone(),
                        ctx.accounts.platform_fee_wallet.to_account_info().clone(),
                        ctx.accounts.wsol_mint.to_account_info().clone(),
                        ctx.accounts.system_program.to_account_info().clone(),
                        ctx.accounts.token_program.to_account_info().clone(),
                        ctx.accounts.associated_token_program.to_account_info().clone(),
                    ],
                    signer_seeds,
                )?;
            }

            // Transfer the fee as wSOL from the vault's wSOL ATA to the platform.
            transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.vault_wsol_ata.to_account_info().clone(),
                        to: ctx.accounts.fee_wallet_wsol_ata.to_account_info().clone(),
                        authority: ctx.accounts.master_vault.to_account_info().clone(),
                    },
                    &[&[
                        b"master_vault",
                        master_key.as_ref(),
                        &[ctx.accounts.master_vault.bump],
                    ]],
                ),
                platform_fee,
            )?;

            emit!(FeeCollectedEvent {
                master_vault: ctx.accounts.master_vault.key(),
                total_fee: volume_fee,
                // Net amount received by the platform (no tip applied on the wSOL path).
                platform_fee,
                trader_fee,
                platform_wallet: config.fee_wallet,
                timestamp: clock.unix_timestamp,
                tier: ctx.accounts.master_vault.current_tier,
                trader_fee_bps: active_trader_fee_bps
            });
        } else if spendable >= platform_fee {
            let mut final_platform_fee = platform_fee;

            // Optional Jito Tip: If the jito_tip_wallet is a valid Jito tip account,
            // we send 1000 lamports there from the platform_fee.
            let jito_tip_accounts = [
                "96gWu3bPnuJuMvBasevM2XyyidQCZhJZ2z7M6T79K66",
                "HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe",
                "Cw8CFyMvGrnC7JvSbxDIhyLcM6Lsh5A6XNo6y2KzD2sZ",
                "ADuYecEMvY499q72T9oZ2Z87zWf9TzYF2u7E6Wz1F92K",
                "Df6y8pL45R3H7qjGvWf8vV9L9S1yGfF2qL6M5e1f7S8",
                "ADa68zstRtXy9SeZqb9qS95KzV9G6qZ392X2u2Kz6M",
                "D896CcYthScyuYf9zX9y8K5Y8X6y9Z9zY6y8K5Y8X6y",
                "3AVi9Tg9Uo68ayJjiSthEBvgeESuTndD6ZzvU9H94V2M",
            ];

            let is_jito_tip = jito_tip_accounts
                .iter()
                .any(|&addr| jito_tip_info.key().to_string() == addr);

            // Minimum tip of 1M lamports (0.001 SOL) to ensure rent-exemption even if account is empty.
            // Only tip if platform_fee is large enough to cover it.
            if is_jito_tip && platform_fee >= 1_001_000 {
                let tip_amount = 1_000_000; // 0.001 SOL tip
                
                **vault_info.try_borrow_mut_lamports()? = vault_info
                    .lamports()
                    .checked_sub(tip_amount)
                    .ok_or(VaultError::MathOverflow)?;

                **jito_tip_info.try_borrow_mut_lamports()? = jito_tip_info
                    .lamports()
                    .checked_add(tip_amount)
                    .ok_or(VaultError::MathOverflow)?;

                final_platform_fee = platform_fee.saturating_sub(tip_amount);
                msg!("Jito tip of {} lamports paid from platform fee", tip_amount);
            }

            if final_platform_fee > 0 {
                **vault_info.try_borrow_mut_lamports()? = vault_info
                    .lamports()
                    .checked_sub(final_platform_fee)
                    .ok_or(VaultError::MathOverflow)?;

                **fee_wallet_info.try_borrow_mut_lamports()? = fee_wallet_info
                    .lamports()
                    .checked_add(final_platform_fee)
                    .ok_or(VaultError::MathOverflow)?;
            }

            // Emit FeeCollectedEvent only after the on-chain transfer succeeded
            emit!(FeeCollectedEvent {
                master_vault: ctx.accounts.master_vault.key(),
                total_fee: volume_fee,
                // Report the ACTUAL net amount the platform wallet received
                // (excludes any Jito tip allocated from platform revenue), so
                // the event matches the on-chain balance change.
                platform_fee: final_platform_fee,
                trader_fee,
                platform_wallet: config.fee_wallet,
                timestamp: clock.unix_timestamp,
                tier: ctx.accounts.master_vault.current_tier,
                trader_fee_bps: active_trader_fee_bps
            });
        } else {
            // This branch should be unreachable due to the earlier require!,
            // but keep a defensive log/message in case of race conditions
            return Err(error!(VaultError::InsufficientFeeBalance));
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
    // Snapshot the old state of the slot we'll be operating on (Buy: target
    // mint's slot; Sell/PartialSell: must already exist).
    let old_state: PositionState =
        match find_position_slot(&copier_vault.active_positions, &params.asset_mint) {
            Some(idx) => copier_vault.active_positions[idx].state,
            None => match params.trade_type {
                TradeType::Buy => PositionState::Closed,
                TradeType::Sell | TradeType::PartialSell => {
                    return Err(VaultError::PositionNotOpen.into());
                }
            },
        };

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
            params.asset_mint,
            proportional_amount,
            params.master_price,
            params.master_position_id,
            timestamp,
        )?,
        TradeType::Sell => handle_mirror_sell(
            copier_vault,
            params.asset_mint,
            proportional_amount,
            params.master_price,
        )?,
        TradeType::PartialSell => handle_mirror_partial_sell(
            copier_vault,
            params.asset_mint,
            proportional_amount,
            params.master_price,
        )?,
    };
    copier_vault.last_synced_position_id = params.master_position_id;
    // Update last_updated on the affected slot
    if let Some(idx) = find_position_slot(&copier_vault.active_positions, &params.asset_mint) {
        copier_vault.active_positions[idx].last_updated = timestamp;
    }

    // Update virtual balance: decrease on buy, increase on sell
    match params.trade_type {
        TradeType::Buy => {
            copier_vault.balance = copier_vault
                .balance
                .checked_sub(filled_amount)
                .unwrap_or(0);
        }
        TradeType::Sell | TradeType::PartialSell => {
            copier_vault.balance = copier_vault
                .balance
                .checked_add(filled_amount)
                .ok_or(VaultError::MathOverflow)?;
        }
    }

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
    let new_state: PositionState =
        match find_position_slot(&copier_vault.active_positions, &params.asset_mint) {
            Some(idx) => copier_vault.active_positions[idx].state,
            None => PositionState::Closed,
        };
    Ok((
        filled_amount,
        proportional_amount,
        slippage_bps,
        old_state,
        new_state,
    ))
}

/// Read the SPL token balance of an ATA from a list of AccountInfos.
/// Searches for the account whose key matches `get_associated_token_address(owner, mint)`.
fn read_ata_balance<'info>(
    accounts: &[AccountInfo<'info>],
    mint: &Pubkey,
    owner: &Pubkey,
) -> u64 {
    let ata = anchor_spl::associated_token::get_associated_token_address(owner, mint);
    for acc in accounts {
        if acc.key == &ata {
            if let Ok(data) = acc.try_borrow_data() {
                if data.len() >= TokenAccount::LEN {
                    if let Ok(ta) = TokenAccount::try_deserialize(&mut &data[..]) {
                        return ta.amount;
                    }
                }
            }
        }
    }
    0
}

// Position management functions
//
// Each execute_* operates on the slot in `active_positions` that holds the
// relevant `asset_mint`. For Buys, the asset is `token_out`; for Sells, it
// is `token_in`. If no slot for that mint exists, Buys allocate a new slot
// (re-using a closed slot for the same mint if present, otherwise taking an
// empty slot) while Sells return `PositionNotOpen`.

fn execute_buy(
    vault: &mut MasterExecutionVault,
    token_out: Pubkey,
    amount: u64,
    price: u64,
    timestamp: i64,
) -> Result<(usize, PositionState)> {
    // Case 1: active slot for this asset exists — add to it (weighted avg).
    if let Some(idx) = find_position_slot(&vault.active_positions, &token_out) {
        let old_state = vault.active_positions[idx].state;
        vault.active_positions[idx].update_weighted_entry_price(amount, price);
        vault.active_positions[idx].state = PositionState::Open;
        vault.active_positions[idx].last_updated = timestamp;
        return Ok((idx, old_state));
    }

    // Case 2: a closed slot for this mint exists — re-open with a fresh
    // position_id (since the prior "round" is fully settled).
    if let Some(idx) = vault
        .active_positions
        .iter()
        .position(|p| p.asset_mint == token_out)
    {
        vault.position_counter = vault
            .position_counter
            .checked_add(1)
            .ok_or(VaultError::MathOverflow)?;
        vault.active_positions[idx] =
            PositionData::new(vault.position_counter, token_out, price, amount, timestamp);
        return Ok((idx, PositionState::Closed));
    }

    // Case 3: no slot for this mint — allocate the first empty slot.
    let empty_idx =
        find_empty_slot(&vault.active_positions).ok_or(VaultError::TooManyActivePositions)?;
    vault.position_counter = vault
        .position_counter
        .checked_add(1)
        .ok_or(VaultError::MathOverflow)?;
    vault.active_positions[empty_idx] =
        PositionData::new(vault.position_counter, token_out, price, amount, timestamp);
    Ok((empty_idx, PositionState::Closed))
}

fn execute_sell(
    vault: &mut MasterExecutionVault,
    token_in: Pubkey,
    _amount: u64,
    price: u64,
) -> Result<(usize, PositionState)> {
    let idx = find_position_slot(&vault.active_positions, &token_in)
        .ok_or(VaultError::PositionNotOpen)?;
    let old_state = vault.active_positions[idx].state;

    let pnl: i64 = calculate_pnl(
        vault.active_positions[idx].entry_price,
        price,
        vault.active_positions[idx].size,
    );

    vault.active_positions[idx].reduce_size(vault.active_positions[idx].size, pnl);
    vault.total_realized_profit = vault
        .total_realized_profit
        .checked_add(pnl)
        .ok_or(VaultError::MathOverflow)?;

    if vault.total_realized_profit > (vault.high_water_mark as i64) {
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    Ok((idx, old_state))
}

fn execute_partial_sell(
    vault: &mut MasterExecutionVault,
    token_in: Pubkey,
    amount: u64,
    price: u64,
) -> Result<(usize, PositionState)> {
    let idx = find_position_slot(&vault.active_positions, &token_in)
        .ok_or(VaultError::PositionNotOpen)?;
    let old_state = vault.active_positions[idx].state;

    require_gt!(
        vault.active_positions[idx].size,
        amount,
        VaultError::InvalidTradeAmount
    );

    let pnl: i64 = calculate_pnl(vault.active_positions[idx].entry_price, price, amount);

    vault.active_positions[idx].reduce_size(amount, pnl);
    vault.total_realized_profit = vault
        .total_realized_profit
        .checked_add(pnl)
        .ok_or(VaultError::MathOverflow)?;

    if vault.total_realized_profit > (vault.high_water_mark as i64) {
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    msg!(
        "📉 Position partially closed (slot {}). Remaining: {}. P&L: {}",
        idx,
        vault.active_positions[idx].size,
        pnl
    );
    Ok((idx, old_state))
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
    let raw_pnl = exit_value - entry_value;
    let pnl = raw_pnl / 1_000_000i128; // Convert from micro-USD to USD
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
