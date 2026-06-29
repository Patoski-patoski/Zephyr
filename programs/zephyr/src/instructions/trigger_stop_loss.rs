// smart_contract/programs/zephyr/src/instructions/trigger_stop_loss.rs
//
// Week 7: Permissionless stop-loss instruction for copier vaults.
//
// Can be called by anyone (backend executor, keeper, or copier themselves).
// The program enforces ALL rules:
//   - Position must be open
//   - stop_loss_trigger_bps must be > 0 (feature enabled)
//   - stop_loss_triggered guard must be false
//   - oracle_price must be below the stop-loss threshold
//
// After this fires the backend executes the Jupiter swap and updates DB state.
//
// Design mirrors trigger_profit_take.rs intentionally so both paths share
// the same guard (`profit_taken` / `stop_loss_triggered`) and neither can
// re-fire once the other has already set its flag.

use crate::errors::VaultError;
use crate::state::config::Config;
use crate::state::copier_vault::CopierVault;
use crate::state::master_trade::MasterTrade;
use crate::state::position_types::{find_position_slot, PositionState};
use crate::state::risk_config::RiskConfig;
use crate::utils::risk_checks::RiskChecker;
use anchor_lang::prelude::*;

// ── Accounts ────────────────────────────────────────────────────────────────

#[derive(Accounts)]
pub struct TriggerStopLoss<'info> {
    /// Must match config.trusted_executor.
    /// Set config.trusted_executor = Pubkey::default() to disable
    /// this instruction entirely during an emergency key rotation.

    #[account(
        mut,
        constraint = config.trusted_executor != Pubkey::default()
            @ VaultError::UnauthorizedExecutor,
        constraint = executor.key() == config.trusted_executor
            @ VaultError::UnauthorizedExecutor,
    )]
    pub executor: Signer<'info>,

    /// The copier vault whose position we are stop-lossing out of.
    #[account(
        mut,
        seeds = [
            b"vault",
            copier_vault.copier.as_ref(),
            copier_vault.master_vault.as_ref(),
        ],
        bump = copier_vault.bump,
        constraint = !copier_vault.is_paused @ VaultError::CopierVaultPaused,
    )]
    pub copier_vault: Account<'info, CopierVault>,

    /// Week 7: MasterTrade storage for Slot-based execution.
    #[account(
        init_if_needed,
        payer = executor,
        space = 8 + MasterTrade::INIT_SPACE,
        seeds = [
            MasterTrade::SEED,
            copier_vault.master_vault.as_ref(),
        ],
        bump
    )]
    pub master_trade: Account<'info, MasterTrade>,

    /// Protocol risk config — read to verify emergency override status.
    #[account(seeds = [RiskConfig::SEED], bump = risk_config.bump)]
    pub config: Account<'info, Config>,
    pub risk_config: Account<'info, RiskConfig>,

    pub system_program: Program<'info, System>,
}

// ── Events ───────────────────────────────────────────────────────────────────

/// Emitted when a copier vault's stop-loss is triggered.
/// Backend listens for this to execute the Jupiter swap.
#[event]
pub struct StopLossTriggeredEvent {
    pub copier_vault: Pubkey,
    pub position_id: u64,
    /// Oracle price that crossed the stop-loss threshold (micro-USD)
    pub oracle_price: u64,
    /// Entry price of the position (micro-USD)
    pub entry_price: u64,
    /// How far below entry the price has fallen (bps)
    pub loss_bps: u64,
    /// Quantity to sell (in position size units)
    pub sell_quantity: u64,
    /// Remaining position size after the sell
    pub remaining_size: u64,
    /// Unrealized loss for the sold portion (negative, micro-USD)
    pub unrealized_loss: i64,
    pub timestamp: i64,
}

/// Emitted after the backend confirms the Jupiter swap settled.
#[event]
pub struct StopLossSettledEvent {
    pub copier_vault: Pubkey,
    pub position_id: u64,
    pub sell_quantity: u64,
    pub received_amount: u64,
    pub realized_loss: i64,
    pub timestamp: i64,
}

// ── Handler ───────────────────────────────────────────────────────────────────

/// Handler for trigger_stop_loss.
///
/// Flow:
/// 1.  Validate stop-loss is enabled (stop_loss_trigger_bps > 0)
/// 2.  Validate position is open and not already stop-lossed this cycle
/// 3.  Validate oracle price is BELOW the stop-loss threshold
/// 4.  Calculate loss in basis points
/// 5.  Confirm threshold is breached
/// 6.  Calculate sell_quantity = size × stop_loss_sell_bps / 10_000
/// 7.  Validate sell_quantity > 0
/// 8.  Calculate unrealized loss for the sold portion
/// 9.  Set stop_loss_triggered = true (prevents re-trigger)
/// 10. Reduce position size; update state
/// 11. Check and auto-pause if daily loss limit is now breached
/// 12. Emit StopLossTriggeredEvent for backend
pub fn handler(
    ctx: Context<TriggerStopLoss>,
    target_mint: Pubkey, // asset mint of the slot to stop-loss out of
    oracle_price: u64,
) -> Result<()> {
    let vault_key = ctx.accounts.copier_vault.key();
    let vault = &mut ctx.accounts.copier_vault;
    let clock = Clock::get()?;

    // 0. SYNC: Ensure daily risk window is up to date
    RiskChecker::sync_daily_loss(vault, clock.unix_timestamp);

    // ─────────────────────────────────────────────────────────────────────
    // 1. VALIDATE: Stop-loss must be configured
    // ─────────────────────────────────────────────────────────────────────
    require!(
        vault.stop_loss_trigger_bps > 0,
        VaultError::InvalidTakeProfitParameters // reuse closest error variant
    );

    // ─────────────────────────────────────────────────────────────────────
    // 1.5 LOCATE: Find the slot for target_mint
    // ─────────────────────────────────────────────────────────────────────
    let slot_idx = find_position_slot(&vault.active_positions, &target_mint)
        .ok_or(VaultError::PositionNotOpen)?;
    let pos = &vault.active_positions[slot_idx];

    // ─────────────────────────────────────────────────────────────────────
    // 2. VALIDATE: Position must be open and not already triggered this cycle
    // ─────────────────────────────────────────────────────────────────────
    require!(
        pos.state == PositionState::Open || pos.state == PositionState::PartialClosed,
        VaultError::PositionNotOpen
    );
    require!(
        !vault.stop_loss_triggered,
        VaultError::PositionNotOpen // already fired this cycle
    );
    // Profit-take and stop-loss are mutually exclusive within one position cycle
    require!(!pos.profit_taken, VaultError::PositionNotOpen);

    let entry_price = pos.entry_price;
    let position_size = pos.size;
    let position_id = pos.position_id;

    // ─────────────────────────────────────────────────────────────────────
    // 3. VALIDATE: Oracle price must be BELOW entry price
    // ─────────────────────────────────────────────────────────────────────
    require!(
        oracle_price < entry_price,
        VaultError::ProfitThresholdNotMet // price not yet at stop-loss level
    );

    // ─────────────────────────────────────────────────────────────────────
    // 4. CALCULATE: Loss in basis points (price drop from entry)
    // loss_bps = (entry_price - oracle_price) * 10_000 / entry_price
    // e.g. entry=$1.00, oracle=$0.95 → loss_bps = 500 (5% loss)
    // ─────────────────────────────────────────────────────────────────────
    let loss_bps: u64 = (entry_price - oracle_price)
        .checked_mul(10_000)
        .and_then(|v| v.checked_div(entry_price))
        .ok_or(VaultError::MathOverflow)?;

    // ─────────────────────────────────────────────────────────────────────
    // 5. VALIDATE: Loss threshold must be met
    // ─────────────────────────────────────────────────────────────────────
    require_gte!(
        loss_bps,
        vault.stop_loss_trigger_bps as u64,
        VaultError::ProfitThresholdNotMet
    );

    // ─────────────────────────────────────────────────────────────────────
    // 6. CALCULATE: Sell quantity
    // sell_quantity = position_size * stop_loss_sell_bps / 10_000
    // ─────────────────────────────────────────────────────────────────────
    let sell_quantity: u64 = (position_size as u128)
        .checked_mul(vault.stop_loss_sell_bps as u128)
        .and_then(|v| v.checked_div(10_000))
        .and_then(|v| u64::try_from(v).ok())
        .ok_or(VaultError::MathOverflow)?;

    require_gt!(sell_quantity, 0u64, VaultError::SellQuantityZero);

    // ─────────────────────────────────────────────────────────────────────
    // 7. CALCULATE: Unrealized loss for the sold portion (always negative)
    // unrealized_loss = (oracle_price - entry_price) * sell_quantity
    // ─────────────────────────────────────────────────────────────────────
    let entry_value = (entry_price as i128)
        .checked_mul(sell_quantity as i128)
        .ok_or(VaultError::MathOverflow)?;
    let exit_value = (oracle_price as i128)
        .checked_mul(sell_quantity as i128)
        .ok_or(VaultError::MathOverflow)?;
    let unrealized_loss: i64 = (exit_value - entry_value) as i64; // will be negative

    // ─────────────────────────────────────────────────────────────────────
    // 8. SET: stop_loss_triggered = true (re-trigger guard)
    // ─────────────────────────────────────────────────────────────────────
    vault.stop_loss_triggered = true;

    // ─────────────────────────────────────────────────────────────────────
    // 9. UPDATE: Position size and state
    // ─────────────────────────────────────────────────────────────────────
    let remaining_size = position_size.saturating_sub(sell_quantity);
    vault.active_positions[slot_idx].size = remaining_size;

    if remaining_size == 0 {
        vault.active_positions[slot_idx].state = PositionState::Closed;
    } else {
        vault.active_positions[slot_idx].state = PositionState::PartialClosed;
    }

    // Accumulate realized loss into position
    vault.active_positions[slot_idx].realized_profit = vault.active_positions[slot_idx]
        .realized_profit
        .checked_add(unrealized_loss)
        .ok_or(VaultError::MathOverflow)?;

    vault.total_realized_profit = vault
        .total_realized_profit
        .checked_add(unrealized_loss)
        .ok_or(VaultError::MathOverflow)?;

    vault.active_positions[slot_idx].last_updated = clock.unix_timestamp;

    // ─────────────────────────────────────────────────────────────────────
    // 10. AUTO-PAUSE: Check daily loss limit after stop-loss fires
    // If (daily_start_balance - current_balance) / daily_start_balance > daily_loss_limit_bps
    // then auto-pause the vault to prevent further losses.
    // Note: balance update happens off-chain after Jupiter swap; we use the
    // unrealized_loss as a proxy here.
    // ─────────────────────────────────────────────────────────────────────
    if vault.daily_loss_limit_bps > 0 && vault.daily_loss_start_balance > 0 {
        // Estimate post-swap balance: balance minus the value of what we're selling
        let estimated_loss_lamports = (sell_quantity as i128)
            .checked_mul(entry_price as i128 - oracle_price as i128)
            .unwrap_or(0)
            / 1_000_000; // scale from micro-USD to lamports (approx)

        let estimated_new_balance = vault
            .balance
            .saturating_sub(estimated_loss_lamports.unsigned_abs() as u64);
        let daily_loss = vault
            .daily_loss_start_balance
            .saturating_sub(estimated_new_balance);

        if vault.daily_loss_start_balance > 0 {
            let daily_loss_bps = (daily_loss as u128)
                .checked_mul(10_000)
                .and_then(|v| v.checked_div(vault.daily_loss_start_balance as u128))
                .unwrap_or(0) as u64;

            if daily_loss_bps >= vault.daily_loss_limit_bps as u64 {
                vault.is_paused = true;
                msg!(
                    "⚠️  Daily loss limit reached ({}bps). Vault auto-paused.",
                    daily_loss_bps
                );
            }
        }
    }

    // 10.5. Week 7: Initialize MasterTrade for Slot-based execution
    {
        let master_trade = &mut ctx.accounts.master_trade;
        master_trade.master_vault = vault.master_vault;
        master_trade.position_id = position_id;
        // In stop-loss, the asset being "mirrored" is the one being sold
        master_trade.asset_mint = target_mint;
        master_trade.trade_type = 2; // PartialSell (or full if remaining_size == 0)
        master_trade.master_amount = sell_quantity;
        master_trade.execution_slot = clock.slot;
        master_trade.execution_price = oracle_price;
        master_trade.timestamp = clock.unix_timestamp;
        master_trade.bump = ctx.bumps.master_trade;
    }

    // ─────────────────────────────────────────────────────────────────────
    // 11. EMIT: Event for backend to execute Jupiter swap
    // ─────────────────────────────────────────────────────────────────────
    emit!(StopLossTriggeredEvent {
        copier_vault: vault_key,
        position_id,
        oracle_price,
        entry_price,
        loss_bps,
        sell_quantity,
        remaining_size,
        unrealized_loss,
        timestamp: clock.unix_timestamp,
    });

    msg!("🛑 Stop-loss triggered!");
    msg!("  Asset Mint       : {}", target_mint);
    msg!("  Position ID      : {}", position_id);
    msg!("  Entry Price      : {} µUSD", entry_price);
    msg!("  Oracle Price     : {} µUSD", oracle_price);
    msg!("  Loss             : {} bps", loss_bps);
    msg!("  Sell Quantity    : {} units", sell_quantity);
    msg!("  Remaining Size   : {} units", remaining_size);
    msg!("  Unrealized Loss  : {} µUSD", unrealized_loss);

    Ok(())
}

// ── Unit Tests ────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    // use super::*;

    #[test]
    fn test_loss_bps_five_percent() {
        let entry_price: u64 = 1_000_000; // $1.00
        let oracle_price: u64 = 950_000; // $0.95 — 5% loss

        let loss_bps = (entry_price - oracle_price)
            .checked_mul(10_000)
            .and_then(|v| v.checked_div(entry_price))
            .unwrap();

        assert_eq!(loss_bps, 500); // 500 bps = 5%
    }

    #[test]
    fn test_loss_threshold_exactly_met() {
        let entry_price: u64 = 1_000_000;
        let trigger_bps: u64 = 500;
        let oracle_price: u64 = 950_000; // exactly 5% below entry

        let loss_bps = (entry_price - oracle_price)
            .checked_mul(10_000)
            .and_then(|v| v.checked_div(entry_price))
            .unwrap();

        assert!(loss_bps >= trigger_bps);
    }

    #[test]
    fn test_sell_quantity_full_exit() {
        let position_size: u64 = 1000;
        let stop_loss_sell_bps: u64 = 10_000; // 100%

        let sell_qty = (position_size as u128)
            .checked_mul(stop_loss_sell_bps as u128)
            .and_then(|v| v.checked_div(10_000))
            .and_then(|v| u64::try_from(v).ok())
            .unwrap();

        assert_eq!(sell_qty, 1000);
    }

    #[test]
    fn test_sell_quantity_partial_exit() {
        let position_size: u64 = 1000;
        let stop_loss_sell_bps: u64 = 5_000; // 50%

        let sell_qty = (position_size as u128)
            .checked_mul(stop_loss_sell_bps as u128)
            .and_then(|v| v.checked_div(10_000))
            .and_then(|v| u64::try_from(v).ok())
            .unwrap();

        assert_eq!(sell_qty, 500);
    }

    #[test]
    fn test_unrealized_loss_negative() {
        let entry_price: u64 = 1_000_000;
        let oracle_price: u64 = 900_000; // $0.90 — 10% loss
        let sell_quantity: u64 = 100;

        let entry_value = (entry_price as i128) * (sell_quantity as i128);
        let exit_value = (oracle_price as i128) * (sell_quantity as i128);
        let loss = (exit_value - entry_value) as i64;

        assert!(loss < 0, "Expected negative loss, got {}", loss);
    }
}
