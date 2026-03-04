// smart_contract/programs/zephyr/src/utils/risk_checks.rs
//
// Week 7: Shared risk-check utilities.
//
// Used by copy-execution instructions to:
//   - Validate position size against RiskConfig caps
//   - Check and reset daily loss tracking
//   - Compute proportional and Kelly-criterion position sizes

use crate::errors::VaultError;
use crate::state::copier_vault::CopierVault;
use anchor_lang::prelude::*;

/// Number of seconds in one calendar day.
pub const SECONDS_PER_DAY: i64 = 86_400;

pub struct RiskChecker;

impl RiskChecker {
    /// Check if a trade is allowed based on risk parameters (Immutable Invariants)
    pub fn validate_trade(vault: &CopierVault, trade_amount: u64) -> Result<()> {
        // 1. Check if vault is paused
        require!(!vault.is_paused, VaultError::CopierVaultPaused);

        // 2. Daily Loss Check
        if vault.daily_loss_limit_bps > 0 && vault.daily_loss_start_balance > 0 {
            let current_loss = vault.daily_loss_start_balance.saturating_sub(vault.balance);
            let loss_bps = (current_loss as u128)
                .saturating_mul(10_000)
                .saturating_div(vault.daily_loss_start_balance as u128)
                as u64;

            require!(
                loss_bps < vault.daily_loss_limit_bps as u64,
                VaultError::DailyLossLimitExceeded
            );
        }

        // 3. Trade Size Check (percentage of current balance)
        let max_trade_size: u64 = vault
            .balance
            .checked_mul(vault.risk_params.max_trade_size_pct as u64)
            .and_then(|val: u64| -> Option<u64> { val.checked_div(100) })
            .ok_or(VaultError::MathOverflow)?;

        require!(
            trade_amount <= max_trade_size,
            VaultError::TradeSizeExceeded
        );

        // 4. Max Loss Check (Absolute loss relative to total deposits)
        let total_loss: u64 = vault.total_deposited.saturating_sub(vault.balance);
        let max_loss: u64 = vault
            .total_deposited
            .checked_mul(vault.risk_params.max_loss_pct as u64)
            .and_then(|val: u64| -> Option<u64> { val.checked_div(100) })
            .ok_or(VaultError::MathOverflow)?;

        require!(total_loss <= max_loss, VaultError::MaxLossExceeded);

        // 5. Drawdown Check (Loss relative to the high-water mark/peak)
        let current_drawdown: u64 = vault.stats.peak_balance.saturating_sub(vault.balance);
        let max_drawdown: u64 = vault
            .stats
            .peak_balance
            .checked_mul(vault.risk_params.max_drawdown_pct as u64)
            .and_then(|val: u64| -> Option<u64> { val.checked_div(100) })
            .ok_or(VaultError::MathOverflow)?;

        require!(
            current_drawdown <= max_drawdown,
            VaultError::MaxDrawdownExceeded
        );

        Ok(())
    }

    /// Sync daily loss tracking: resets balance/loss if 24h window passed.
    pub fn sync_daily_loss(vault: &mut CopierVault, current_timestamp: i64) {
        let elapsed = current_timestamp.saturating_sub(vault.last_day_reset);

        if elapsed >= SECONDS_PER_DAY || vault.daily_loss_start_balance == 0 {
            // Reset window
            vault.daily_loss_start_balance = vault.balance;
            vault.daily_loss_lamports = 0;
            vault.last_day_reset = current_timestamp;
            msg!(
                "📅 Daily risk window reset. Start balance: {}",
                vault.daily_loss_start_balance
            );
        }
    }

    /// Update peak balance (for high-water mark tracking)
    pub fn update_peak_balance(vault: &mut CopierVault) {
        if vault.balance > vault.stats.peak_balance {
            vault.stats.peak_balance = vault.balance;
        }
    }

    /// Fixed percentage allocation sizing.
    pub fn fixed_pct_position_size(
        vault_balance: u64,
        allocation_bps: u16,
        token_price: u64,
    ) -> Result<u64> {
        require!(token_price > 0, VaultError::MathOverflow);

        let allocated = (vault_balance as u128)
            .checked_mul(allocation_bps as u128)
            .and_then(|v| v.checked_div(10_000))
            .ok_or(VaultError::MathOverflow)?;

        let size = allocated
            .checked_div(token_price as u128)
            .ok_or(VaultError::MathOverflow)?;

        Ok(size as u64)
    }

    /// Kelly Criterion position sizing.
    pub fn kelly_allocation_bps(
        win_prob_bps: u16,
        avg_win_bps: u16,
        avg_loss_bps: u16,
        max_allocation_bps: u16,
    ) -> u16 {
        if avg_win_bps == 0 || win_prob_bps == 0 {
            return 0;
        }

        let p = win_prob_bps as i64;
        let q = 10_000i64 - p;
        let b = avg_win_bps as i64;
        let l = avg_loss_bps as i64;

        let numerator = p * b - q * l;
        if numerator <= 0 {
            return 0;
        }

        let kelly_bps = (numerator * 10_000 / (b * 10_000)).min(max_allocation_bps as i64);
        kelly_bps.max(0) as u16
    }

    /// Volatility-adjusted position sizing.
    pub fn volatility_adjusted_size(
        base_size: u64,
        current_vol_bps: u16,
        baseline_vol_bps: u16,
    ) -> u64 {
        if baseline_vol_bps == 0 || current_vol_bps == 0 {
            return base_size;
        }

        let effective_vol = current_vol_bps.max(baseline_vol_bps) as u128;
        let baseline = baseline_vol_bps as u128;

        let adjusted = (base_size as u128)
            .saturating_mul(baseline)
            .saturating_div(effective_vol);

        adjusted as u64
    }
}

// ── Unit Tests ────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_fixed_pct_position_size() {
        // 10% of 1 SOL (10^9 lamports) at price $1.00 (10^6 micro-USD)
        // 10^9 * 1000 / 10000 = 10^8 allocated lamports
        // 10^8 / 10^6 = 100 units
        let size = RiskChecker::fixed_pct_position_size(1_000_000_000, 1_000, 1_000_000).unwrap();
        assert_eq!(size, 100);
    }

    #[test]
    fn test_kelly_positive_edge() {
        let bps = RiskChecker::kelly_allocation_bps(5_500, 800, 400, 2_000);
        assert!(bps > 0);
    }

    #[test]
    fn test_volatility_adjusted_reduces_size() {
        let adjusted = RiskChecker::volatility_adjusted_size(1_000, 6_000, 3_000);
        assert_eq!(adjusted, 500);
    }
}
