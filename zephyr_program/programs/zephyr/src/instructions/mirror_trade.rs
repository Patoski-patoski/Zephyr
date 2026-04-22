// smart_contract/programs/zephyr/src/instructions/mirror_trade.rs

use crate::errors::VaultError;
use crate::instructions::call_trade;
use crate::state::config::Config;
use crate::state::copier_vault::CopierVault;
use crate::state::master_trade::MasterTrade;
use crate::state::master_vault::MasterExecutionVault;
use crate::state::position_types::{PositionData, PositionState, TradeType};
use crate::utils::risk_checks::RiskChecker;
use anchor_lang::prelude::*;

/// Mirror a master vault trade
/// Called by the indexer service when it detects a TradeExecutedEvent
#[derive(Accounts)]
pub struct MirrorTrade<'info> {
    /// The copier vault that will mirror the trade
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
    pub copier_vault: Account<'info, CopierVault>,

    /// The master vault being copied (read-only for validation)
    #[account(
        seeds = [
            b"master_vault",
            master_vault.master_wallet.as_ref()
        ],
        bump = master_vault.bump,
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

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

    /// Authority that can trigger mirror trades (indexer service)
    /// todo: In production, we'll use a PDA or multisig for better security
    pub authority: Signer<'info>,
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
    let old_state = copier_vault.current_position.state;

    // Reset daily window if needed
    RiskChecker::sync_daily_loss(copier_vault, timestamp);

    if copier_capital == 0 {
        return Err(VaultError::InvalidTradeAmount.into());
    }

    let raw_proportional_amount = calculate_proportional_amount(
        params.master_amount,
        master_total_volume,
        copier_capital,
    )?;

    // Clamp to the copier's max position size (same logic as call_trade atomic path)
    let max_allowed = raw_proportional_amount;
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

/// Handler for mirror_trade instruction
pub fn handler(ctx: Context<MirrorTrade>, params: MirrorTradeParams) -> Result<()> {
    let copier_vault: &mut Account<'_, CopierVault> = &mut ctx.accounts.copier_vault;
    let master_vault: &Account<'_, MasterExecutionVault> = &ctx.accounts.master_vault;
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

    msg!(
        "🔄 Mirroring trade from master vault {}",
        master_vault.key()
    );
    msg!("  Position ID: {}", params.master_position_id);
    msg!("  Trade Type: {:?}", params.trade_type);
    msg!("  Master Amount: {}", params.master_amount);
    msg!(
        "  Slot: {} (Execution: {}, Grace: {})",
        current_slot,
        execution_slot,
        grace_window
    );

    let master_capital = if master_vault.total_deposits > 0 {
        master_vault.total_deposits
    } else {
        master_vault.to_account_info().lamports()
    }.max(1);

    let (filled_amount, proportional_amount, slippage_bps, old_state, new_state) =
        apply_mirror_to_copier(
            copier_vault,
            master_capital,
            &params,
            clock.unix_timestamp,
        )?;

    if old_state != new_state {
        emit!(call_trade::PositionStateChangedEvent {
            vault: copier_vault.key(),
            position_id: copier_vault.current_position.position_id,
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

    msg!("✅ Trade mirrored successfully!");
    msg!("  Filled: {} / {}", filled_amount, proportional_amount);
    msg!(
        "  New Position State: {:?}",
        copier_vault.current_position.state
    );

    Ok(())
}

/// handle mirroring a buy trade
pub fn handle_mirror_buy(
    vault: &mut CopierVault,
    amount: u64,
    price: u64,
    master_position_id: u64,
    timestamp: i64,
) -> Result<(u64, u16)> {
    // Check if we should re-enter after full exit
    if vault.current_position.state == PositionState::Closed {
        if !vault.allow_reentry_after_full_exit {
            msg!("⏭️  Re-entry disabled. Skipping trade.");
            return Err(VaultError::CopierVaultPaused.into()); // Reuse existing error
        }

        // start a new position matching master's position ID
        vault.current_position = PositionData::new(master_position_id, price, amount, timestamp);

        msg!("📈 New position started (re-entry)");
    } else {
        // Add to existing position with weighted average entry price
        vault
            .current_position
            .update_weighted_entry_price(amount, price);
        vault.current_position.state = PositionState::Open;

        msg!(
            "📈 Position increased. New weighted entry: {}",
            vault.current_position.entry_price
        );
    }

    let filled_amount = amount;
    let slippage_bps = 0;

    Ok((filled_amount, slippage_bps))
}

/// Handle mirroring a full sell trade
pub fn handle_mirror_sell(vault: &mut CopierVault, amount: u64, price: u64) -> Result<(u64, u16)> {
    require!(
        vault.current_position.state != PositionState::Closed,
        VaultError::TradeFromWalletNotAllowed
    );

    // Calculated realized P&L
    let pnl = calculate_realized_pnl(
        vault.current_position.entry_price,
        price,
        vault.current_position.size,
    );

    // Close the position
    vault
        .current_position
        .reduce_size(vault.current_position.size, pnl);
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

    msg!("📉 Position fully closed. P&L: {}", pnl);

    let filled_amount: u64 = amount;
    let slippage_bps: u16 = 0;

    Ok((filled_amount, slippage_bps))
}

// Handle mirroring a partial sell trade
pub fn handle_mirror_partial_sell(
    vault: &mut CopierVault,
    amount: u64,
    price: u64,
) -> Result<(u64, u16)> {
    require!(
        vault.current_position.state != PositionState::Closed,
        VaultError::InvalidTradeAmount
    );
    require!(
        amount < vault.current_position.size,
        VaultError::InvalidTradeAmount
    );

    // Calculate realized p7l for the sold portion
    let pnl: i64 = calculate_realized_pnl(vault.current_position.entry_price, price, amount);

    // Reduce position
    vault.current_position.reduce_size(amount, pnl);
    vault.total_realized_profit = vault
        .total_realized_profit
        .checked_add(pnl)
        .ok_or(VaultError::MathOverflow)?;

    // Update high-water mark
    if vault.total_realized_profit > (vault.high_water_mark as i64) {
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    msg!(
        "📉 Position partially closed. Remaining: {}. P&L: {}",
        vault.current_position.size,
        pnl
    );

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