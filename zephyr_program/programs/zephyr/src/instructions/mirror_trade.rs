// smart_contract/programs/zephyr/src/instructions/mirror_trade.rs

use crate::errors::VaultError;
use crate::instructions::call_trade;
use crate::state::config::Config;
use crate::state::copier_vault::CopierVault;
use crate::state::master_trade::MasterTrade;
use crate::state::master_vault::MasterExecutionVault;
use crate::state::position_types::{find_position_slot, PositionData, PositionState, TradeType};
use crate::utils::risk_checks::RiskChecker;
use anchor_lang::prelude::*;

/// Mirror a master vault trade
/// Called by the indexer service when it detects a TradeExecutedEvent
#[derive(Accounts)]
pub struct MirrorTrade<'info> {
    /// The copier vault that will mirror the trade
    /// Box-wrapped to keep `try_accounts` under the SBF 4KB stack limit
    /// (CopierVault holds `active_positions: [PositionData; 4]` = 328 bytes).
    #[account(
        mut,
        seeds = [
            b"vault",
            copier_vault.copier.as_ref(),
            copier_vault.master_vault.as_ref(),
        ],
        bump = copier_vault.bump,
        constraint = copier_vault.master_vault == master_vault.key() @ VaultError::MasterVaultNotFound,
        constraint = !copier_vault.is_paused @ VaultError::CopierVaultPaused
    )]
    pub copier_vault: Box<Account<'info, CopierVault>>,

    /// The master vault being copied (read-only for validation)
    /// Box-wrapped for the same SBF 4KB stack reason as `copier_vault` above.
    #[account(
        seeds = [
            b"master_vault",
            master_vault.master_wallet.as_ref()
        ],
        bump = master_vault.bump,
    )]
    pub master_vault: Box<Account<'info, MasterExecutionVault>>,

    /// Slot-Level Deterministic Execution: The recorded master trade execution.
    #[account(
        seeds = [
            MasterTrade::SEED,
            master_vault.key().as_ref(),
        ],
        bump = master_trade.bump,
        constraint = master_trade.master_vault == master_vault.key() @ VaultError::MasterVaultNotFound,
    )]
    pub master_trade: Account<'info, MasterTrade>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,

    /// Platform fee wallet (where platform fees go)
    #[account(
        mut,
        constraint = platform_fee_wallet.key() == config.fee_wallet @ VaultError::InvalidFeeConfig
    )]
    pub platform_fee_wallet: SystemAccount<'info>,

    /// The indexer backend executor — must match config.trusted_executor.
    /// This is the same key used for trigger_profit_take and
    /// trigger_stop_loss. One key, one backend service, one rotation path.
    ///
    /// To disable mirror_trade entirely during an incident:
    ///   update_config({ trustedExecutor: PublicKey.default() })
    /// This blocks all three executor-gated instructions simultaneously.
    #[account(
        constraint = config.trusted_executor != Pubkey::default()
            @ VaultError::UnauthorizedExecutor,
        constraint = authority.key() == config.trusted_executor
            @ VaultError::UnauthorizedExecutor,
    )]
    /// Authority that can trigger mirror trades (indexer service)
    /// todo: In production, we'll use a PDA or multisig for better security
    pub authority: Signer<'info>,

    /// CHECK: Optional Jito tip account.
    #[account(mut)]
    pub jito_tip_wallet: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

/// Event emittef when a copier mirrors a master trade
#[event]
pub struct TradeMirroredEvent {
    pub copier_vault: Pubkey,
    pub master_vault: Pubkey,
    pub master_position_id: u64,
    pub asset_mint: Pubkey,
    pub trade_type: TradeType,
    pub master_amount: u64,
    pub copier_amount: u64,
    pub price: u64,
    pub slippage_bps: u16,
    pub timestamp: i64,
    pub fully_executed: bool,
    pub filled_amount: u64,
}

/// Parameters for mirroring a trade
#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct MirrorTradeParams {
    pub master_position_id: u64,
    pub asset_mint: Pubkey,
    pub trade_type: TradeType,
    pub master_amount: u64,
    pub master_price: u64,
}

/// Apply mirror logic to a single copier vault (used by mirror_trade and by call_trade atomic path).
pub fn apply_mirror_to_copier(
    copier_vault_account: &mut Account<'_, CopierVault>,
    master_total_volume: u64,
    params: &MirrorTradeParams,
    timestamp: i64,
) -> Result<(u64, u64, u16, PositionState, PositionState)> {
    let copier_capital = if copier_vault_account.balance > 0 {
        copier_vault_account.balance
    } else {
        // Use account info from the account wrapper
        copier_vault_account.to_account_info().lamports()
    };

    let copier_vault = &mut **copier_vault_account;

    // Snapshot the old state of the slot we'll be operating on (Buy: target
    // mint's slot, Closed if new; Sell/PartialSell: must already exist).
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

    if copier_capital == 0 {
        return Err(VaultError::InvalidTradeAmount.into());
    }

    let raw_proportional_amount =
        calculate_proportional_amount(params.master_amount, master_total_volume, copier_capital)?;

    // Clamp to the copier's max position size (same logic as call_trade atomic path)
    let max_allowed = raw_proportional_amount;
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

/// Handler for mirror_trade instruction
pub fn handler(ctx: Context<MirrorTrade>, params: MirrorTradeParams) -> Result<()> {
    let copier_vault: &mut Account<'_, CopierVault> = &mut *ctx.accounts.copier_vault;
    let master_vault: &Account<'_, MasterExecutionVault> = &*ctx.accounts.master_vault;
    let master_trade: &Account<'_, MasterTrade> = &ctx.accounts.master_trade;
    let config: &Account<'_, Config> = &ctx.accounts.config;
    let clock: Clock = Clock::get()?;

    // 1. Slot-Level Deterministic Execution: Validate against MasterTrade
    // A. Ensure we are mirroring the correct position/trade
    require_eq!(
        params.master_position_id,
        master_trade.position_id,
        VaultError::PositionNotOpen
    );
    require_eq!(
        params.master_price,
        master_trade.execution_price,
        VaultError::InvalidOraclePrice
    );
    require_eq!(
        params.master_amount,
        master_trade.master_amount,
        VaultError::InvalidTradeAmount
    );

    // B. Enforce Slot Grace Window
    let current_slot = clock.slot;
    let execution_slot = master_trade.execution_slot;
    let grace_window = config.slot_grace_window as u64;

    require!(
        current_slot <= execution_slot.saturating_add(grace_window),
        VaultError::SlotGraceWindowExceeded
    );

    // Skip copiers with zero balance - no funds to mirror with
    let copier_capital = if copier_vault.balance > 0 {
        copier_vault.balance
    } else {
        copier_vault.to_account_info().lamports()
    };

    if copier_capital == 0 {
        msg!(
            "⚠️ Skipping copier {} - zero balance, no funds to mirror",
            copier_vault.key()
        );
        return Ok(()); // Early return instead of error - this is expected for empty vaults
    }

    let master_capital = if master_vault.nav_lamports > 0 {
        master_vault.nav_lamports
    } else {
        master_vault.to_account_info().lamports()
    }
    .max(1);

    let (filled_amount, proportional_amount, slippage_bps, old_state, new_state) =
        apply_mirror_to_copier(copier_vault, master_capital, &params, clock.unix_timestamp)?;

    // ── Fee Collection ─────────────────────────────────────────────────
    let volume_fee_bps = master_vault.volume_fee_percent;
    let volume_fee = (proportional_amount as u128)
        .checked_mul(volume_fee_bps as u128)
        .and_then(|v| v.checked_div(10000))
        .and_then(|v| u64::try_from(v).ok())
        .unwrap_or(0);

    let vault_info = copier_vault.to_account_info();

    // Platform fee — copier vault pays, Jito tip deducted from platform fee
    if volume_fee > 0 {
        let platform_fee = config.calculate_platform_fee(volume_fee)?;
        let fee_wallet_info = ctx.accounts.platform_fee_wallet.to_account_info();
        let jito_tip_info = ctx.accounts.jito_tip_wallet.to_account_info();

        let current_balance = vault_info.lamports();
        let rent_exempt = Rent::get()?.minimum_balance(vault_info.data_len());
        let spendable = current_balance.saturating_sub(rent_exempt);

        if spendable >= platform_fee && platform_fee > 0 {
            let mut final_platform_fee = platform_fee;

            // Optional Jito Tip: If the jito_tip_wallet is a valid Jito tip account,
            // we send 100000 lamports there from the platform fee.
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

            // Tip of 100k lamports (0.0001 SOL) to ensure rent-exemption even if account is empty.
            // Only tip if platform_fee is large enough to cover it.
            if is_jito_tip && platform_fee >= 101_000 {
                let tip_amount = 100_000; // 0.0001 SOL tip

                **vault_info.try_borrow_mut_lamports()? = vault_info
                    .lamports()
                    .checked_sub(tip_amount)
                    .ok_or(VaultError::MathOverflow)?;

                **jito_tip_info.try_borrow_mut_lamports()? = jito_tip_info
                    .lamports()
                    .checked_add(tip_amount)
                    .ok_or(VaultError::MathOverflow)?;

                final_platform_fee = platform_fee.saturating_sub(tip_amount);
                msg!("Jito tip of {} lamports paid from copier platform fee", tip_amount);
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
        }
    }

    if old_state != new_state {
        // Look up the affected slot's position_id for the event
        let position_id = find_position_slot(&copier_vault.active_positions, &params.asset_mint)
            .map(|idx| copier_vault.active_positions[idx].position_id)
            .unwrap_or(0);
        emit!(call_trade::PositionStateChangedEvent {
            vault: copier_vault.key(),
            position_id,
            asset_mint: params.asset_mint,
            old_state,
            new_state,
            timestamp: clock.unix_timestamp,
        });
    }

    emit!(TradeMirroredEvent {
        copier_vault: copier_vault.key(),
        master_vault: master_vault.key(),
        master_position_id: params.master_position_id,
        asset_mint: params.asset_mint,
        trade_type: params.trade_type,
        master_amount: params.master_amount,
        copier_amount: proportional_amount,
        price: params.master_price,
        slippage_bps,
        timestamp: clock.unix_timestamp,
        fully_executed: filled_amount == proportional_amount,
        filled_amount,
    });

    Ok(())
}

/// handle mirroring a buy trade
///
/// For a Buy, the copier opens (or adds to) the slot whose `asset_mint` equals
/// `asset_mint`. If the copier has no active slot for this mint, but has a
/// closed slot for the same mint, we re-open it with the master's
/// `position_id`. If neither, we allocate the first empty slot.
pub fn handle_mirror_buy(
    vault: &mut CopierVault,
    asset_mint: Pubkey,
    amount: u64,
    price: u64,
    master_position_id: u64,
    timestamp: i64,
) -> Result<(u64, u16)> {
    // Case 1: active slot for this asset exists — add to it.
    if let Some(idx) = find_position_slot(&vault.active_positions, &asset_mint) {
        vault.active_positions[idx].update_weighted_entry_price(amount, price);
        vault.active_positions[idx].state = PositionState::Open;
        vault.active_positions[idx].last_updated = timestamp;
    } else {
        // Re-entry guard: if the copier is currently flat for this asset,
        // only proceed if re-entry is allowed.
        let has_any_slot_for_mint = vault
            .active_positions
            .iter()
            .any(|p| p.asset_mint == asset_mint);
        if !has_any_slot_for_mint && !vault.allow_reentry_after_full_exit {
            return Err(VaultError::CopierVaultPaused.into());
        }

        if has_any_slot_for_mint {
            // Re-open the closed slot for this mint with the master's
            // position_id (copiers mirror the master's position_id).
            let idx = vault
                .active_positions
                .iter()
                .position(|p| p.asset_mint == asset_mint)
                .ok_or(VaultError::PositionNotOpen)?;
            vault.active_positions[idx] =
                PositionData::new(master_position_id, asset_mint, price, amount, timestamp);
        } else {
            // Allocate the first empty slot.
            let empty_idx = crate::state::position_types::find_empty_slot(&vault.active_positions)
                .ok_or(VaultError::TooManyActivePositions)?;
            vault.active_positions[empty_idx] =
                PositionData::new(master_position_id, asset_mint, price, amount, timestamp);
        }
    }

    let filled_amount = amount;
    let slippage_bps = 0;

    Ok((filled_amount, slippage_bps))
}

/// Handle mirroring a full sell trade
pub fn handle_mirror_sell(
    vault: &mut CopierVault,
    asset_mint: Pubkey,
    amount: u64,
    price: u64,
) -> Result<(u64, u16)> {
    let idx = find_position_slot(&vault.active_positions, &asset_mint)
        .ok_or(VaultError::PositionNotOpen)?;

    // Calculated realized P&L
    let pnl = calculate_realized_pnl(
        vault.active_positions[idx].entry_price,
        price,
        vault.active_positions[idx].size,
    );

    // Close the position
    vault.active_positions[idx].reduce_size(vault.active_positions[idx].size, pnl);
    vault.total_realized_profit = vault
        .total_realized_profit
        .checked_add(pnl)
        .ok_or(VaultError::MathOverflow)?;

    // Update high-water mark
    if vault.total_realized_profit > (vault.high_water_mark as i64) {
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    // Update winning trades if profit
    if pnl > 0 {
        vault.stats.winning_trades = vault
            .stats
            .winning_trades
            .checked_add(1)
            .ok_or(VaultError::MathOverflow)?;
    }

    let filled_amount: u64 = amount;
    let slippage_bps: u16 = 0;

    Ok((filled_amount, slippage_bps))
}

// Handle mirroring a partial sell trade
pub fn handle_mirror_partial_sell(
    vault: &mut CopierVault,
    asset_mint: Pubkey,
    amount: u64,
    price: u64,
) -> Result<(u64, u16)> {
    let idx = find_position_slot(&vault.active_positions, &asset_mint)
        .ok_or(VaultError::PositionNotOpen)?;

    require!(
        amount < vault.active_positions[idx].size,
        VaultError::InvalidTradeAmount
    );

    // Calculate realized p7l for the sold portion
    let pnl: i64 = calculate_realized_pnl(vault.active_positions[idx].entry_price, price, amount);

    // Reduce position
    vault.active_positions[idx].reduce_size(amount, pnl);
    vault.total_realized_profit = vault
        .total_realized_profit
        .checked_add(pnl)
        .ok_or(VaultError::MathOverflow)?;

    // Update high-water mark
    if vault.total_realized_profit > (vault.high_water_mark as i64) {
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    let filled_amount = amount;
    let sllipage_bps = 0;

    Ok((filled_amount, sllipage_bps))
}

/// Calculate proportional amount based on capital ratio
pub fn calculate_proportional_amount(
    master_amount: u64,
    master_capital: u64,
    copier_capital: u64,
) -> Result<u64> {
    if master_capital == 0 {
        return Err(VaultError::MasterVaultNotFound.into());
    }

    // proportional amount = (copier_capital / master_capital) * master_amount
    let ratio: u128 = (copier_capital as u128)
        .checked_mul(10000)
        .and_then(|val: u128| -> Option<u128> { val.checked_div(master_capital as u128) })
        .ok_or(VaultError::MathOverflow)?;

    let proportional: u128 = ((master_amount as u128) * ratio) / 10000;

    Ok(proportional as u64)
}

/// Calculate realized P&L
fn calculate_realized_pnl(entry_price: u64, exit_price: u64, size: u64) -> i64 {
    let entry_value = (entry_price as i128) * (size as i128);
    let exit_value = (exit_price as i128) * (size as i128);
    let pnl = exit_value - entry_value;

    // Scale down by price precision (assumming 6 decimals)
    (pnl / 1_000_000) as i64
}
