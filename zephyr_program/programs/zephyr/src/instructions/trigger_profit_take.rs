use crate::errors::VaultError;
use crate::state::master_trade::MasterTrade;
use crate::state::master_vault::MasterExecutionVault;
use crate::state::position_types::{find_position_slot, PositionState};
use crate::state::tier_config::TierConfig;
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

    /// Tier configuration PDA — used to look up the tier-based fee split
    /// for success fee revenue sharing between master trader and platform.
    #[account(
        seeds = [TierConfig::SEED],
        bump = tier_config.bump,
    )]
    pub tier_config: Account<'info, TierConfig>,

    /// Platform fee wallet — receives Zephyr's share of the success fee.
    #[account(
        mut,
        constraint = platform_fee_wallet.key() == config.fee_wallet
        @ VaultError::UnauthorizedAccess,
    )]
    /// CHECK: Validated against config.fee_wallet
    pub platform_fee_wallet: AccountInfo<'info>,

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
    pub platform_fee_usd: u64,
    pub trader_fee_usd: u64,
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
    let _config = &ctx.accounts.config;
    let tier_config = &ctx.accounts.tier_config;
    let clock = Clock::get()?;

    // ─────────────────────────────────────────────────────────────
    // 1. LOCATE: Find the slot for target_mint
    // ─────────────────────────────────────────────────────────────
    let slot_idx = find_position_slot(&ctx.accounts.master_vault.active_positions, &target_mint)
        .ok_or(VaultError::PositionNotOpen)?;
    let pos = &ctx.accounts.master_vault.active_positions[slot_idx];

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
    let profit_bps: u64 = (oracle_price - entry_price)
        .checked_mul(10_000)
        .and_then(|v| v.checked_div(entry_price))
        .ok_or(VaultError::MathOverflow)?;

    // ─────────────────────────────────────────────────────────────
    // 6. VALIDATE: Profit threshold must be met
    // ─────────────────────────────────────────────────────────────
    require_gte!(
        profit_bps,
        ctx.accounts.master_vault.take_profit_trigger_bps as u64,
        VaultError::ProfitThresholdNotMet
    );

    // ─────────────────────────────────────────────────────────────
    // 7. CALCULATE: Sell quantity (what to sell on Jupiter)
    // ─────────────────────────────────────────────────────────────
    let sell_quantity: u64 = (position_size as u128)
        .checked_mul(ctx.accounts.master_vault.take_profit_sell_bps as u128)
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
    // 9. CALCULATE: Success fee split (before mutating vault)
    // ─────────────────────────────────────────────────────────────
    let old_total_profit = ctx.accounts.master_vault.total_realized_profit;
    let new_total_profit = old_total_profit
        .checked_add(realized_pnl_micro_usd)
        .ok_or(VaultError::MathOverflow)?;

    let mut platform_fee_amount: u64 = 0;
    let mut trader_fee_amount: u64 = 0;
    let mut new_hwm = ctx.accounts.master_vault.high_water_mark;

    if new_total_profit > (ctx.accounts.master_vault.high_water_mark as i64) {
        let previous_peak = (ctx.accounts.master_vault.high_water_mark as i64).max(old_total_profit);
        let taxable_profit = (new_total_profit - previous_peak).max(0) as u64;

        if taxable_profit > 0 {
            let success_fee_bps = ctx.accounts.master_vault.success_fee_percent as u128;
            let total_success_fee = ((taxable_profit as u128) * success_fee_bps / 10000) as u64;

            let tier = ctx.accounts.master_vault.current_tier;
            let trader_fee_bps = tier_config.trader_fee_bps_for_tier(tier) as u128;
            let platform_fee_bps = (10000u128).saturating_sub(trader_fee_bps);

            platform_fee_amount = (total_success_fee as u128 * platform_fee_bps / 10000) as u64;
            trader_fee_amount = (total_success_fee as u128 * trader_fee_bps / 10000) as u64;
        }

        new_hwm = new_total_profit as u64;
    }

    // ─────────────────────────────────────────────────────────────
    // 10. TRANSFER: Platform's share of success fee to fee_wallet
    // ─────────────────────────────────────────────────────────────
    if platform_fee_amount > 0 {
        let vault_info = ctx.accounts.master_vault.to_account_info();
        let fee_wallet_info = ctx.accounts.platform_fee_wallet.to_account_info();

        let current_balance = vault_info.lamports();
        let rent_exempt = Rent::get()?.minimum_balance(vault_info.data_len());
        let spendable = current_balance.saturating_sub(rent_exempt);

        if spendable >= platform_fee_amount {
            **vault_info.try_borrow_mut_lamports()? = vault_info
                .lamports()
                .checked_sub(platform_fee_amount)
                .ok_or(VaultError::MathOverflow)?;

            **fee_wallet_info.try_borrow_mut_lamports()? = fee_wallet_info
                .lamports()
                .checked_add(platform_fee_amount)
                .ok_or(VaultError::MathOverflow)?;

            msg!(
                "Success fee split: {} lamports to platform, {} lamports to trader",
                platform_fee_amount,
                trader_fee_amount
            );
        }
    }

    // ─────────────────────────────────────────────────────────────
    // 11. UPDATE VAULT STATE (all mutations after lamport transfer)
    // ─────────────────────────────────────────────────────────────
    {
        let vault = &mut ctx.accounts.master_vault;

        // Position realized profit
        vault.active_positions[slot_idx].realized_profit = vault.active_positions[slot_idx]
            .realized_profit
            .checked_add(realized_pnl_micro_usd)
            .ok_or(VaultError::MathOverflow)?;

        // Total realized profit and HWM
        vault.total_realized_profit = new_total_profit;
        vault.high_water_mark = new_hwm;

        // Trader's share of success fee
        vault.total_fees_earned = vault
            .total_fees_earned
            .checked_add(trader_fee_amount)
            .ok_or(VaultError::MathOverflow)?;

        // NAV deduction for platform fee
        vault.nav_lamports = vault
            .nav_lamports
            .checked_sub(platform_fee_amount)
            .ok_or(VaultError::MathOverflow)?;

        // profit_taken guard
        vault.active_positions[slot_idx].profit_taken = true;

        // Position size and state
        let remaining_size = position_size.saturating_sub(sell_quantity);
        vault.active_positions[slot_idx].size = remaining_size;

        if remaining_size == 0 {
            vault.active_positions[slot_idx].state = PositionState::Closed;
        } else {
            vault.active_positions[slot_idx].state = PositionState::PartialClosed;
        }

        vault.active_positions[slot_idx].last_updated = clock.unix_timestamp;
    }

    // ─────────────────────────────────────────────────────────────
    // 12. MasterTrade for Slot-based execution
    // ─────────────────────────────────────────────────────────────
    {
        let master_trade = &mut ctx.accounts.master_trade;
        master_trade.master_vault = vault_key;
        master_trade.position_id = position_id;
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
        remaining_size: position_size.saturating_sub(sell_quantity),
        realized_profit_usd: realized_pnl_micro_usd as u64,
        platform_fee_usd: platform_fee_amount,
        trader_fee_usd: trader_fee_amount,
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
    msg!("  Remaining Size   : {} units", position_size.saturating_sub(sell_quantity));
    msg!("  Realized PnL     : {} µUSD", realized_pnl_micro_usd);
    msg!("  Platform Fee     : {} µUSD", platform_fee_amount);
    msg!("  Trader Fee       : {} µUSD", trader_fee_amount);
    msg!("  New HWM          : {} µUSD", ctx.accounts.master_vault.high_water_mark);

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
