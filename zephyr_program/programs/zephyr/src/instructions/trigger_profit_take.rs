use crate::errors::VaultError;
use crate::state::master_trade::MasterTrade;
use crate::state::master_vault::MasterExecutionVault;
use crate::state::position_types::{find_position_slot, PositionState};
use crate::state::Config;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct TriggerProfitTake<'info> {
    /// Must match config.trusted_executor.
    /// Set config.trusted_executor = Pubkey::default() to disable
    /// this instruction entirely during an emergency key rotation
    #[account(
        mut,
        constraint = config.trusted_executor != Pubkey::default()
        @ VaultError::UnauthorizedAccess,
        constraint = executor.key() == config.trusted_executor
        @ VaultError::UnauthorizedAccess,
    )]
    pub executor: Signer<'info>,

    #[account(
        mut,
        seeds = [
            b"master_vault",
            master_vault.master_wallet.as_ref(),
        ],
        bump = master_vault.bump,
        constraint = !master_vault.is_paused @ VaultError::MasterVaultPaused,
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

    /// Week 7: MasterTrade storage for Slot-based execution.
    #[account(
        init_if_needed,
        payer = executor,
        space = 8 + MasterTrade::INIT_SPACE,
        seeds = [
            MasterTrade::SEED,
            master_vault.key().as_ref(),
        ],
        bump
    )]
    pub master_trade: Account<'info, MasterTrade>,

    pub config: Account<'info, Config>,

    pub system_program: Program<'info, System>,
}

#[event]
pub struct ProfitTakeTriggeredEvent {
    pub master_vault: Pubkey,
    pub position_id: u64,
    pub oracle_price: u64,
    pub entry_price: u64,
    pub profit_bps: u64,
    pub sell_quantity: u64,
    pub remaining_size: u64,
    pub realized_profit_usd: u64,
    pub fees_earned_usd: u64, // ← NOW PROPERLY DEFINED
    pub timestamp: i64,
}

#[event]
pub struct ProfitTakeSettledEvent {
    pub master_vault: Pubkey,
    pub position_id: u64,
    pub sell_quantity: u64,
    pub received_amount: u64,
    pub realized_profit: i64,
    pub timestamp: i64,
}

/// Handler for trigger_profit_take.
///
/// Flow:
/// 1. Validate position is open and profit_taken is false
/// 2. Validate oracle_price crosses the take_profit_trigger_bps threshold
/// 3. Calculate sell_quantity = size * take_profit_sell_bps / 10_000
/// 4. Validate sell_quantity > 0
/// 5. Calculate realized PnL for the sold portion
/// 6. Calculate and collect fees
/// 7. Mark profit_taken = true (prevents re-trigger)
/// 8. Reduce position size and update state
/// 9. Accumulate realized profit
/// 10. Update high_water_mark if new profit is higher
/// 11. Emit ProfitTakeTriggeredEvent for backend
pub fn handler(
    ctx: Context<TriggerProfitTake>,
    target_mint: Pubkey, // asset mint of the slot to take profit on
    oracle_price: u64,   // micro-USD price from backend
) -> Result<()> {
    let vault_key = ctx.accounts.master_vault.key();
    let vault = &mut ctx.accounts.master_vault;
    let _config = &ctx.accounts.config;
    let clock = Clock::get()?;

    // ─────────────────────────────────────────────────────────────
    // 1. LOCATE: Find the slot for target_mint
    // ─────────────────────────────────────────────────────────────
    let slot_idx = find_position_slot(&vault.active_positions, &target_mint)
        .ok_or(VaultError::PositionNotOpen)?;
    let pos = &vault.active_positions[slot_idx];

    // ─────────────────────────────────────────────────────────────
    // 2. VALIDATE: Position must be open
    // ─────────────────────────────────────────────────────────────
    require!(
        pos.state == PositionState::Open || pos.state == PositionState::PartialClosed,
        VaultError::PositionNotOpen
    );

    // ─────────────────────────────────────────────────────────────
    // 3. VALIDATE: profit_taken must be false (prevent re-trigger)
    // ─────────────────────────────────────────────────────────────
    require!(!pos.profit_taken, VaultError::PositionNotOpen);

    let entry_price = pos.entry_price;
    let position_size = pos.size;
    let position_id = pos.position_id;
    let asset_mint = pos.asset_mint;

    // ─────────────────────────────────────────────────────────────
    // 4. VALIDATE: Oracle price must be above entry price
    // ─────────────────────────────────────────────────────────────
    require_gt!(oracle_price, entry_price, VaultError::ProfitThresholdNotMet);

    // ─────────────────────────────────────────────────────────────
    // 5. CALCULATE: Profit in basis points
    // ─────────────────────────────────────────────────────────────
    // profit_bps = (oracle_price - entry_price) * 10_000 / entry_price
    // Example: entry=$10 (10_000_000 µUSD), oracle=$11 (11_000_000 µUSD)
    // profit_bps = (11_000_000 - 10_000_000) * 10_000 / 10_000_000 = 1000 bps = 10%
    let profit_bps: u64 = (oracle_price - entry_price)
        .checked_mul(10_000)
        .and_then(|v| v.checked_div(entry_price))
        .ok_or(VaultError::MathOverflow)?;

    // ─────────────────────────────────────────────────────────────
    // 6. VALIDATE: Profit threshold must be met
    // ─────────────────────────────────────────────────────────────
    require_gte!(
        profit_bps,
        vault.take_profit_trigger_bps as u64,
        VaultError::ProfitThresholdNotMet
    );

    // ─────────────────────────────────────────────────────────────
    // 7. CALCULATE: Sell quantity (what to sell on Jupiter)
    // ─────────────────────────────────────────────────────────────
    // sell_quantity = position_size * take_profit_sell_bps / 10_000
    // Example: size=1000 units, sell_bps=5000 (50%) → sell 500 units
    let sell_quantity: u64 = (position_size as u128)
        .checked_mul(vault.take_profit_sell_bps as u128)
        .and_then(|v| v.checked_div(10_000))
        .and_then(|v| u64::try_from(v).ok())
        .ok_or(VaultError::MathOverflow)?;

    require_gt!(sell_quantity, 0u64, VaultError::SellQuantityZero);

    // ─────────────────────────────────────────────────────────────
    // 8. CALCULATE: Realized PnL for the sold portion
    // ─────────────────────────────────────────────────────────────
    let entry_value = (entry_price as i128)
        .checked_mul(sell_quantity as i128)
        .ok_or(VaultError::MathOverflow)?;

    let exit_value = (oracle_price as i128)
        .checked_mul(sell_quantity as i128)
        .ok_or(VaultError::MathOverflow)?;

    let realized_pnl_micro_usd: i64 = (exit_value - entry_value) as i64;

    // ─────────────────────────────────────────────────────────────
    // 9. UPDATE: Vault realized profit and HWM (moved up for fee calculation)
    // ─────────────────────────────────────────────────────────────
    vault.active_positions[slot_idx].realized_profit = vault.active_positions[slot_idx]
        .realized_profit
        .checked_add(realized_pnl_micro_usd)
        .ok_or(VaultError::MathOverflow)?;

    let old_total_profit = vault.total_realized_profit;
    vault.total_realized_profit = vault
        .total_realized_profit
        .checked_add(realized_pnl_micro_usd)
        .ok_or(VaultError::MathOverflow)?;

    // ─────────────────────────────────────────────────────────────
    // 10. CALCULATE & COLLECT: Fees on NEW profit above High-Water Mark
    // ─────────────────────────────────────────────────────────────
    let mut fee_amount: u64 = 0;
    if vault.total_realized_profit > (vault.high_water_mark as i64) {
        // portion_above_hwm = total_profit - max(old_total_profit, hwm)
        let previous_peak = (vault.high_water_mark as i64).max(old_total_profit);
        let taxable_profit = (vault.total_realized_profit - previous_peak).max(0) as u64;

        if taxable_profit > 0 {
            let success_fee_bps = vault.success_fee_percent as u128;
            fee_amount = ((taxable_profit as u128) * success_fee_bps / 10000) as u64;
        }

        // Update HWM to the new peak
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    // Update vault fee tracking
    vault.total_fees_earned = vault
        .total_fees_earned
        .checked_add(fee_amount)
        .ok_or(VaultError::MathOverflow)?;

    // ─────────────────────────────────────────────────────────────
    // 11. SET: profit_taken = true (re-entry guard)
    // ─────────────────────────────────────────────────────────────
    // This prevents double-triggering while the Jupiter swap settles.
    // Will be reset after record_profit_take is called (Week 6 Part 2).
    vault.active_positions[slot_idx].profit_taken = true;

    // ─────────────────────────────────────────────────────────────
    // 12. UPDATE: Position size and state after partial sell
    // ─────────────────────────────────────────────────────────────
    let remaining_size = position_size.saturating_sub(sell_quantity);
    vault.active_positions[slot_idx].size = remaining_size;

    if remaining_size == 0 {
        vault.active_positions[slot_idx].state = PositionState::Closed;
    } else {
        vault.active_positions[slot_idx].state = PositionState::PartialClosed;
    }

    vault.active_positions[slot_idx].last_updated = clock.unix_timestamp;

    // 12.5. Week 7: Initialize MasterTrade for Slot-based execution
    {
        let master_trade = &mut ctx.accounts.master_trade;
        master_trade.master_vault = vault_key;
        master_trade.position_id = position_id;
        // In profit-taking, the asset being "mirrored" is the one being sold
        master_trade.asset_mint = asset_mint;
        master_trade.trade_type = 2; // PartialSell
        master_trade.master_amount = sell_quantity;
        master_trade.execution_slot = clock.slot;
        master_trade.execution_price = oracle_price;
        master_trade.timestamp = clock.unix_timestamp;
        master_trade.bump = ctx.bumps.master_trade;
    }

    // ─────────────────────────────────────────────────────────────
    // 13. EMIT: Event for backend to execute Jupiter swap
    // ─────────────────────────────────────────────────────────────
    emit!(ProfitTakeTriggeredEvent {
        master_vault: vault_key,
        position_id,
        oracle_price,
        entry_price,
        profit_bps,
        sell_quantity,
        remaining_size,
        realized_profit_usd: realized_pnl_micro_usd as u64,
        fees_earned_usd: fee_amount,
        timestamp: clock.unix_timestamp,
    });

    // ─────────────────────────────────────────────────────────────
    // 14. LOG: Debug info
    // ─────────────────────────────────────────────────────────────
    msg!("✅ Profit-take triggered!");
    msg!("  Asset Mint       : {}", asset_mint);
    msg!("  Position ID      : {}", position_id);
    msg!("  Entry Price      : {} µUSD", entry_price);
    msg!("  Oracle Price     : {} µUSD", oracle_price);
    msg!("  Profit           : {} bps", profit_bps);
    msg!("  Sell Quantity    : {} units", sell_quantity);
    msg!("  Remaining Size   : {} units", remaining_size);
    msg!("  Realized PnL     : {} µUSD", realized_pnl_micro_usd);
    msg!("  Fees Collected   : {} µUSD", fee_amount);
    msg!("  New HWM          : {} µUSD", vault.high_water_mark);

    Ok(())
}

#[cfg(test)]
mod tests {
    // use super::*;

    #[test]
    fn test_profit_bps_calculation() {
        let entry_price: u64 = 1_000_000; // $1.00
        let oracle_price: u64 = 1_100_000; // $1.10

        let profit_bps = (oracle_price - entry_price)
            .checked_mul(10_000)
            .and_then(|v| v.checked_div(entry_price))
            .unwrap();

        assert_eq!(profit_bps, 1000); // 1000 bps = 10% profit
    }

    #[test]
    fn test_threshold_exactly_met() {
        let entry_price: u64 = 1_000_000;
        let trigger_bps: u64 = 1000;
        let oracle_price: u64 = 1_100_000; // exactly 10% above entry

        let profit_bps: u64 = (oracle_price - entry_price)
            .checked_mul(10_000)
            .and_then(|v| v.checked_div(entry_price))
            .unwrap();

        assert!(profit_bps >= trigger_bps);
    }

    #[test]
    fn test_sell_quantity_fifty_percent() {
        let position_size: u64 = 1000;
        let take_profit_sell_bps: u64 = 5000; // 50%

        let sell_qty = (position_size as u128)
            .checked_mul(take_profit_sell_bps as u128)
            .and_then(|v| v.checked_div(10_000))
            .and_then(|v| u64::try_from(v).ok())
            .unwrap();

        assert_eq!(sell_qty, 500);
    }

    #[test]
    fn test_sell_quantity_very_small_position() {
        let position_size: u64 = 50;
        let take_profit_sell_bps: u64 = 100; // 1%

        let sell_qty: u64 = (position_size as u128)
            .checked_mul(take_profit_sell_bps as u128)
            .and_then(|v| v.checked_div(10_000))
            .and_then(|v| u64::try_from(v).ok())
            .unwrap();

        assert_eq!(sell_qty, 0); // Caught by SellQuantityZero check
    }

    #[test]
    fn test_fee_calculation_80_percent() {
        let realized_pnl: i64 = 500_000_000; // $500 in µUSD
        let success_fee_bps: u128 = 8000; // 80%

        let fee = ((realized_pnl as u128) * success_fee_bps / 10000) as u64;

        assert_eq!(fee, 400_000_000); // $400 in µUSD
    }

    #[test]
    fn test_high_water_mark_update() {
        let mut hwm: u64 = 1_000_000_000; // $1,000
        let current_profit: i64 = 1_500_000_000; // $1,500

        if current_profit > 0 {
            let current_profit_u64 = current_profit as u64;
            if current_profit_u64 > hwm {
                hwm = current_profit_u64;
            }
        }

        assert_eq!(hwm, 1_500_000_000); // Updated to new high
    }

    #[test]
    fn test_high_water_mark_no_decrease() {
        let mut hwm: u64 = 1_500_000_000; // Previous high: $1,500
        let current_profit: i64 = 700_000_000; // Current: $700 (loss)

        if current_profit > 0 {
            let current_profit_u64 = current_profit as u64;
            if current_profit_u64 > hwm {
                hwm = current_profit_u64;
            }
        }

        assert_eq!(hwm, 1_500_000_000); // Stays at previous high
    }
}
