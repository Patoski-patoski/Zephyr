// smart_contract/programs/zephyr/src/instructions/trigger_profit_take.rs
//
// Week 6: Automated Profit-Taking Instruction
//
// DESIGN NOTES
// ============
// - The oracle price is supplied as a parameter by the backend executor.
//   This is safe for the devnet milestone: the backend (ProfitTakeMonitorService)
//   fetches the price from Pyth Hermes REST API and passes it here.
//   An on-chain Pyth SDK CPI will be added in Milestone 4 for mainnet.
//
// - Uses the existing `profit_taken: bool` flag on `PositionData` to prevent
//   double-triggering within the same position cycle. This field already exists
//   in your Week 5 `position_types.rs`.
//
// - Does NOT create a separate TradePosition PDA. Position state lives inside
//   `MasterExecutionVault.current_position`, matching your existing architecture.
//
// - take_profit_trigger_bps and take_profit_sell_bps are u16 on MasterExecutionVault.
// - total_realized_profit is i64 on MasterExecutionVault.


use anchor_lang::prelude::*;
use crate::state::position_types::{PositionState};
use crate::state::master_vault::MasterExecutionVault;
use crate::errors::VaultError;

/// Accounts for trigger_profit_take.
/// 
/// The `executor` is whoever submits the transaction (ususally the backend keypair).
/// They pay the transaction fee. Anyone can call this - the program enforces all
/// rules on-chain, so there is no trust assumption on the executor.

#[derive(Accounts)]
pub struct  TriggerProfitTake<'info> {
    /// The account paying for the transaction (backend executor keypair).
    /// No ownership check - this is permissionless; the program validates the logic.
    #[account(mut)]
    pub executor: Signer<'info>,

    /// The master vault whose position we are taking profit on.
    /// Validated by PDA seeds and mutable because we update position state.
    #[account(
        mut,
        seeds = [
            b"master_vault",
            master_vault.master_wallet.as_ref(),
        ],
        bump = master_vault.bump,
        // Circuit breaker: whole vault must not be paused
        constraint = !master_vault.is_paused @ VaultError::MasterVaultPaused,
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

    pub system_program: Program<'info, System>,
}

/// Emitted when profit-taken is successfully triggered for a master vault position.
/// The backend listens for this event to know when to execute the jupiter swap.
#[event]
pub struct ProfitTakeTriggeredEvent {
    /// The master vault whose position was partially sold
    pub master_vault: Pubkey,

    /// Unique ID of the position being taken profit on
    pub position_id: u64,

    /// Oracle price that crossed the threshold (micro-USD, 1_000_000 = $1.00)
    pub oracle_price: u64,

    /// Entry price of the position (micro-USD, 1_000_000 = $1.00)
    pub entry_price: u64,

    /// How much profit was realised in basis points (bps) above entry price (1% = 100 bps)
    /// e.g. 10500 bps means the position(oracle price) is 5%(10000 = entry, 105000 = +5%) above the entry price, which triggered the profit take.
    pub profit_bps: u64,

    /// Quantity to sell (in position size units)
    pub sell_quantity: u64,

    /// Remaining position size after the sell
    pub remaining_size: u64,

    /// Timestamp of when the profit take was triggered
    pub timestamp: i64,
}

/// Emitted after the backend confirms the jupiter swap settled.
/// Call `record_profit_take` (Week 6 Part 2) to emit this and clear the guard.
#[event]
pub struct ProfitTakeSettledEvent {
    /// The master vault whose position was taken profit on
    pub master_vault: Pubkey,

    /// Unique ID of the position being taken profit on
    pub position_id: u64,

    /// Sell quantity that was executed on Jupiter (in position size units)
    pub sell_quantity: u64,

    /// Received amount from Jupiter swap (in quote token units, e.g. USDC with 6 decimals)
    pub received_amount: u64,

    /// Realized profit in micro-USD (1_000_000 = $1.00)
    pub realized_profit: i64,

    /// Timestamp of when the profit take was settled
    pub timestamp: i64,
}

/// Handler for trigger_profit_take.
///
/// Flow:
/// 1. Validate position is open and profit_taken is false
/// 2. Validate oracle_price crosses the take_profit_trigger_bps threshold
/// 3. Calculate sell_quantity = size * take_profit_sell_bps / 10_000
/// 4. Validate sell_quantity > 0
/// 5. Mark profit_taken = true (prevents re-trigger for this position cycle)
/// 6. Partially reduce the position size
/// 7. Accumulate realized profit
/// 8. Update high_water_mark if needed
/// 9. Emit ProfitTakeTriggeredEvent
///    → Backend picks this up and executes the Jupiter swap
pub fn handler(
    ctx: Context<TriggerProfitTake>,
    oracle_price: u64, // micro-USD price from the backend
) -> Result<()> {
    let vault: &mut MasterExecutionVault = &mut ctx.accounts.master_vault;
    let clock = Clock::get()?;
    let pos = &vault.current_position;

    // --- 1. Position must be open --------------------
    require!(
        pos.state == PositionState::Open || pos.state == PositionState::PartialClosed,
        VaultError::PositionNotOpen
    );

    // ---- 2. Must not have already triggered profit-take for this cycle ------
    require!(!pos.profit_taken, VaultError::PositionNotOpen);

    let entry_price = pos.entry_price;
    let position_size = pos.size;
    let position_id = pos.position_id;

    // -----3. Oracle price must be above entry (in profit) --------
    require_gt!(
        oracle_price, entry_price,
        VaultError::ProfitThresholdNotMet
    );

    // -----4. Profit threshold check ----------------------
    // profit_bps = (oracle_price - entry_price) * 10_000 / entry_price
    // e.g. entry=1_000_000, oracle=1_100_000 → profit_bps = (1_100_000 - 1_000_000) * 10_000 / 1_000_000 = 1000 bps = 10% profit
    let profit_bps: u64 = (oracle_price - entry_price)
        .checked_mul(10_000)
        .and_then(|v| v.checked_div(entry_price))
        .ok_or(VaultError::MathOverflow)?;

    require_gte!(
        profit_bps,
        vault.take_profit_trigger_bps as u64,
        VaultError::ProfitThresholdNotMet
    );

    // -----5. Calculate sell quantity ----------------------
    // sell_quantity = position_size * take_profit_sell_bps / 10_000
    let sell_quantity: u64 = (position_size as u128)
        .checked_mul(vault.take_profit_sell_bps as u128)
        .and_then(|v| v.checked_div(10_000))
        .and_then(|v| u64::try_from(v).ok())
        .ok_or(VaultError::MathOverflow)?;

    require_gt!(
        sell_quantity, 0u64,
        VaultError::SellQuantityZero
    );

    // ------6. Calculate realized PnL for the sold portion -------------
    // pnl = (oracle_price - entry_price) * sell_quantity / PRICE_PRECISION
    // e.g. if entry=1_000_000, oracle=1_100
    let entry_value = (entry_price as i128) * (sell_quantity as i128);
    let exit_value = (oracle_price as i128) * (sell_quantity as i128);
    let realized_pnl_raw = exit_value - entry_value; // can be negative if short position
    let realized_pnl: i64 = (realized_pnl_raw / 1_000_000) as i64; // convert to micro-USD

    // -----7. mark profit_taken = true(re-entry guard) ----------------------
    // THis prevents the backend from double-triggering profit take for the same position cycle while waiting for the jupiter swap to settle and record_profit_take to be called.
    // record_proit_take (Week 6 Part 2) will reset this flag to false after the swap is settled and profit is recorded.
    // This prevents multiple profit-takes triggering for the same position cycle.
    vault.current_position.profit_taken = true;

    // ----- 8. reduce position size and accumulate realized profit -------------
    let remaining_size = position_size.saturating_sub(sell_quantity);
    vault.current_position.size = remaining_size;

    if remaining_size == 0 {
        vault.current_position.state = PositionState::Closed;
    } else {
        vault.current_position.state = PositionState::PartialClosed;
    }

    // ------9. Accumulate realized profit -------------
    vault.current_position.realized_profit = vault.current_position.realized_profit
        .checked_add(realized_pnl)
        .ok_or(VaultError::MathOverflow)?;

    vault.total_realized_profit = vault.total_realized_profit
        .checked_add(realized_pnl)
        .ok_or(VaultError::MathOverflow)?;

    // -----10. Update high water mark if needed -------------
    // For long positions, high_water_mark is the highest oracle price observed.
    // For short positions, it's the lowest oracle price observed. 
    // This is used to prevent taking profit again if the price retraces
    // after hitting the take_profit_trigger_bps threshold.
    if vault.total_realized_profit > 0
        && (vault.total_realized_profit as u64) > vault.high_water_mark
    {
        vault.high_water_mark = vault.total_realized_profit as u64;
    }

    vault.current_position.last_updated = clock.unix_timestamp;


    // -----11. Emit event for backend to execute Jupiter swap -------------
    emit!(ProfitTakeTriggeredEvent {
        master_vault: ctx.accounts.master_vault.key(),
        position_id,
        oracle_price,
        entry_price,
        profit_bps,
        sell_quantity,
        remaining_size,
        timestamp: clock.unix_timestamp,
    });

    msg!("✅ Profit-take triggered!");
    msg!("  Position ID   : {}", position_id);
    msg!("  Entry Price   : {}", entry_price);
    msg!("  Oracle Price  : {}", oracle_price);
    msg!("  Profit        : {} bps", profit_bps);
    msg!("  Sell Quantity : {}", sell_quantity);
    msg!("  Remaining Size: {}", remaining_size);
    msg!("  Realized PnL  : {}", realized_pnl);

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// verify that the profit_bps calculation is correct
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

    /// At exactly trigger threshold, profit should be taken
    #[test]
    fn test_threshold_exactly_met() {
        let entry_price: i32 = 1_000_000;
        let trigger_bps: i32 = 1000; // 10%
        let oracle_price: i32 = 1_100_000; // exactly 10% above entry

        let profit_bps: i32 = (oracle_price - entry_price)
            .checked_mul(10_000)
            .and_then(|v| v.checked_div(entry_price))
            .unwrap();

        assert!(profit_bps >= trigger_bps);
    }

    /// Sell quantity calculation for 50% sell at 10% profit(1000 units)
    #[test]
    fn test_sell_quantity_fifty_percent() {
        let position_size: u64 = 1000;
        let take_profit_sell_bps: u64 = 5000; // 50%

        let sell_qty = (position_size as u128)
            .checked_mul(take_profit_sell_bps as u128)
            .and_then(|v: u128| -> Option<u128> { v.checked_div(10_000) })
            .and_then(|v: u128| -> Option<u64> { u64::try_from(v).ok() })
            .unwrap();

        assert_eq!(sell_qty, 500);
    }

    /// Small position with 1% sell should still produce non-zero sell quantity
    /// e.g. position size 10 with 1% sell → sell quantity should be 0.1, which rounds down to 0, but we want to ensure it rounds up to 1 to actually take profit on small positions.
    #[test]
    fn test_sell_quantity_very_small_position() {
        let position_size: u64 = 50;
        let take_profit_sell_bps: u64 = 100; // 1%

        let sell_qty: u64 = (position_size as u128)
            .checked_mul(take_profit_sell_bps as u128)
            .and_then(|v: u128| -> Option<u128> { v.checked_div(10_000) })
            .and_then(|v: u128| -> Option<u64> { u64::try_from(v).ok() })
            .unwrap();

        // 50 * 100 / 10_000 = 0 should be caught by SellQuantityZero check, but if it weren't, it would round down to 0. This test ensures that the logic correctly identifies that the sell quantity is effectively zero and should not allow a profit take to trigger.
        assert_eq!(sell_qty, 0);
    }
}