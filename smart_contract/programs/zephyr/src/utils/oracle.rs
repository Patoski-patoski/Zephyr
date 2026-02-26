// smart_contract/programs/zephyr/src/utils/oracle.rs
//
// On-chain oracle validation helpers for the Zephyr program.
//
// ARCHITECTURE NOTE (Week 6 milestone):
// The oracle price for trigger_profit_take is supplied as an instruction
// parameter by the backend executor (off-chain Pyth Hermes fetch). This is
// safe for the devnet milestone — the backend validates staleness and
// confidence intervals before submitting the transaction.
//
// On-chain Pyth CPI will be integrated in Milestone 4 (mainnet readiness).
// This file provides the validation primitives that will be used by that CPI

use anchor_lang::prelude::*;
use crate::errors::VaultError;

/// Maximum price age in seconds
/// If the oracle price is older than this, the instruction should reject it.
/// For the parameter-based approach (Week 6), this is enforced off-chain
/// by the ProfitTakeMonitorService. For on-chain CPI (Milestone 4), this will be enforced by the program.
pub const MAX_ORACLE_PRICE_AGE: i64 = 60; // 60 seconds

/// Maximum confidence interval as a fraction of price, in basis points.
/// 100 bps = 1% means the confidence interval must be within 1% of the price.
/// If confidence > 1% of price, the feed is too noisy to trade on and the instruction should reject it.
pub const MAX_CONFIDENCE_INTERVAL_BPS: u64 = 100; // 100 bps = 1%

/// Minimum valid price in micro-USD (1 USD = 1_000_000 micro-USD)
/// Rejects obviously bad oracle values (e.g zero, negative prices after casting).
pub const MIN_PRICE_MICROUSD: u64 = 1_000; // 0.001 USD

/// Maximum valid price in micro-USD (e.g. 1 million USD = 1_000_000_000_000 micro-USD)
/// Guards agaianst oracle manipulation / overflow. $10M per token upper bound
pub const MAX_PRICE_MICROUSD: u64 = 10_000_000 * 1_000_000; // 10 million USD

/// Validate an oracle price supplied as an instruction parameter.
///
/// Used in trigger_profit_take to ensure the backend-supplied price is
/// within acceptable sanity bounds before we act on it.
///
/// This does NOT verify the price came from Pyth — that is enforced off-chain
/// (M4 will use on-chain CPI). This function only validates:
///   1. Price is within the valid range (not zero, not absurdly large)
///   2. Price is logically consistent with the entry price
///
/// # Arguments
/// - `oracle_price`: Price in micro-USD (1_000_000 = $1.00)
/// - `entry_price`:  Entry price in micro-USD for range sanity check
///
/// # Errors
/// - `VaultError::MathOverflow` if price is zero or out of range
/// - `VaultError::ProfitThresholdNotMet` if price is below entry
/// 
/// Example:
///   Pyth: $10.00
///   Switchboard: $10.49 (4.9% divergence)
///   max_divergence_bps: 500 (5%)
///   → Returns average: $10.245 ✅
///
///   Pyth: $10.00
///   Switchboard: $10.60 (6% divergence)
///   max_divergence_bps: 500 (5%)
///   → Returns error: OracleDisagreement ❌
pub fn validate_oracle_price(oracle_price: u64, entry_price: u64) -> Result<()> {
    require_gt!(oracle_price, 0u64, VaultError::MathOverflow);
    require_gte!(oracle_price, MIN_PRICE_MICROUSD, VaultError::MathOverflow);
    require!(oracle_price <= MAX_PRICE_MICROUSD, VaultError::MathOverflow);

    // Oracle must be at or above entry for profit take to make sense
    // The threshold check in trigger_profit_take handles the exact bps check.
    require_gte!(oracle_price, entry_price, VaultError::ProfitThresholdNotMet);

    // Sanity: oracle price should not be more than 10x entry price (1 million bps)
    // this catches obviously manipulated price (e.g stale feed + pump).
    // 10x in a single position check is implausible for any real asset.
    let max_sane_price = entry_price.saturating_mul(10);
    require!(oracle_price <= max_sane_price, VaultError::MathOverflow);

    Ok(())
}

/// Calculate profit in basis points above entry.
///
/// profit_bps = (oracle_price - entry_price) * 10_000 / entry_price
///
/// Returns `None` on overflow (entry_price = 0, or multiplication overflow).
///
/// # Examples
/// - entry=$1.00, oracle=$1.05 → 500 bps (5%)
/// - entry=$100.00, oracle=$110.00 → 1000 bps (10%)
/// - entry=$50.00, oracle=$49.00 → -200 bps (-2%)
pub fn profit_bps(oracle_price: u64, entry_price: u64) -> Option<u64> {
    if oracle_price <= entry_price || entry_price == 0 {
        return Some(0); // No profit if price is below entry, and avoid division by zero
    }

    (oracle_price  - entry_price)
        .checked_mul(10_000)?
        .checked_div(entry_price)
}

/// Calculate the quantity to sell given a position size and sell_bps.
///
/// sell_quantity = size * sell_bps / 10_000
///
/// Uses u128 intermediate to prevent overflow on large positions.
/// Returns `None` on overflow or if result exceeds u64::MAX.
pub fn sell_quantity(position_size: u64, sell_bps: u16) -> Option<u64> {
    (position_size as u128)
        .checked_mul(sell_bps as u128)?
        .checked_div(10_000u128)?
        .try_into()
        .ok()
}

/// Calculate the realized PnL for a partial sell.
///
/// realized_pnl = (oracle_price - entry_price) * sell_quantity / PRICE_PRECISION
///
/// Price precision is 1_000_000 (micro-USD), so:
///   pnl = (exit_value - entry_value) / 1_000_000
///
/// Returns i64 because PnL can be negative (safety guard, should be positive
/// for profit-takes but arithmetic shouldn't assume that).
pub fn realized_pnl(oracle_price: u64, entry_price: u64, sell_quantity: u64) -> Option<i64> {
    let entry_value: i128 = (entry_price as i128).checked_mul(sell_quantity as i128)?;
    let exit_value: i128 = (oracle_price as i128).checked_mul(sell_quantity as i128)?;
    let raw_pnl: i128 = exit_value.checked_sub(entry_value)?;
    let pnl: i128 = raw_pnl.checked_div(1_000_000i128)?; // Convert from micro-USD to USD

    i64::try_from(pnl).ok()
}

/// Validates that Pyth and Switchboard prices don't diverge too much.
/// Returns the average price if they're within acceptable range.
///
/// Example:
///   Pyth: $10.00
///   Switchboard: $10.49 (4.9% divergence)
///   max_divergence_bps: 500 (5%)
///   → Returns average: $10.245 ✅
///
///   Pyth: $10.00
///   Switchboard: $10.60 (6% divergence)
///   max_divergence_bps: 500 (5%)
///   → Returns error: OracleDisagreement ❌
pub fn validate_oracle_prices(
    pyth_price: u64,
    switchboard_price: u64,
    max_divergence_bps: u16, // e.g., 500 = 5% max divergence
) -> Result<u64> {
    require_gt!(pyth_price, 0, VaultError::InvalidOraclePrice);
    require_gt!(switchboard_price, 0, VaultError::InvalidOraclePrice);

    // Calculate the difference
    let price_diff = if pyth_price > switchboard_price {
        pyth_price
            .checked_sub(switchboard_price)
            .ok_or(VaultError::MathOverflow)?
    } else {
        switchboard_price
            .checked_sub(pyth_price)
            .ok_or(VaultError::MathOverflow)?
    };

    // Calculate average for divergence check
    let average_price = (pyth_price as u128)
        .checked_add(switchboard_price as u128)
        .ok_or(VaultError::MathOverflow)?
        .checked_div(2)
        .ok_or(VaultError::MathOverflow)? as u64;

    // Divergence = (price_diff / average) * 10_000 bps
    let divergence_bps = (price_diff as u128)
        .checked_mul(10_000)
        .ok_or(VaultError::MathOverflow)?
        .checked_div(average_price as u128)
        .ok_or(VaultError::MathOverflow)? as u64;

    // Ensure divergence is within threshold
    require!(
        divergence_bps <= max_divergence_bps as u64,
        VaultError::OracleDisagreement
    );

    // Return the average price (neutral middle ground)
    Ok(average_price)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_prices_agree_within_threshold() {
        let pyth = 10_000_000; // $10.00
        let switchboard = 10_490_000; // $10.49 (4.9% diff)
        let max_divergence = 500; // 5%

        let result = validate_oracle_prices(pyth, switchboard, max_divergence);
        assert!(result.is_ok());

        let average = result.unwrap();
        assert_eq!(average, 10_245_000); // ($10.00 + $10.49) / 2
    }

    #[test]
    fn test_prices_disagree_exceeds_threshold() {
        let pyth = 10_000_000; // $10.00
        let switchboard = 10_600_000; // $10.60 (6% diff)
        let max_divergence = 500; // 5%

        let result = validate_oracle_prices(pyth, switchboard, max_divergence);
        assert!(result.is_err());
    }

    #[test]
    fn test_prices_identical() {
        let price = 10_000_000;
        let result = validate_oracle_prices(price, price, 500);
        assert!(result.is_ok());
        assert_eq!(result.unwrap(), price);
    }

    #[test]
    fn test_zero_price_rejected() {
        let result = validate_oracle_prices(0, 10_000_000, 500);
        assert!(result.is_err());
    }

    #[test]
    fn test_profit_bps_five_percent() {
        assert_eq!(profit_bps(1_050_000u64, 1_000_000u64), Some(500u64));
    }

    #[test]
    fn test_profit_bps_ten_percent() {
        assert_eq!(profit_bps(1_100_000u64, 1_000_000u64), Some(1000u64));
    }

    #[test]
    fn test_profit_bps_no_profit() {
        assert_eq!(profit_bps(900_000u64, 1_000_000u64), Some(0u64));
    }

    #[test]
    fn test_sell_quantity_fifty_percent() {
        assert_eq!(sell_quantity(100u64, 5000u16), Some(50u64));
    }

    #[test]
    fn test_sell_quantity_twenty_five_percent() {
        assert_eq!(sell_quantity(200u64, 2500u16), Some(50u64));
    }

    #[test]
    fn test_realized_pnl_positive() {
        // 10% profit on 100 units at $1.00 entry
        let entry = 1_000_000u64; // $1.00
        let oracle = 1_100_000u64; // $1.10
        let quantity = 100u64;
        // pnl = (1_100_000 - 1_000_000) * 100 / 1_000_000 = 10
        assert_eq!(realized_pnl(oracle, entry, quantity), Some(10));
    }

    #[test]
    fn test_validate_price_range() {
        // Valid price within range
        assert!(validate_oracle_price(1_000_000u64, 1_000_000u64).is_ok());

        // price = 0 should fail
        assert!(validate_oracle_price(0u64, 1_000_000u64).is_err());

        // Price below entry -> should fail
        assert!(validate_oracle_price(900_000u64, 1_000_000u64).is_err());

        // Price > 10x entry -> should fail
        assert!(validate_oracle_price(11_000_000u64, 1_000_000u64).is_err());
    }
}