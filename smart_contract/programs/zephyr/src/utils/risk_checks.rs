use anchor_lang::prelude::*;
use crate::state::copier_vault::*;
use crate::errors::VaultError;

/// Risk management utilities
pub struct RiskChecker;

impl RiskChecker {
    /// Check if a trade is allowed based on risk parameters
    pub fn validate_trade(
        vault: &CopierVault,
        trade_amount: u64,
    ) -> Result<()> {
        // Check if vault is paused
        require!(!vault.is_paused, VaultError::VaultPaused);

        // Check trade size limit
        let max_trade_size: u64 = vault.balance
            .checked_mul(vault.risk_params.max_trade_size_pct as u64)
            .unwrap()
            .checked_div(100)
            .unwrap();

        require!(
            trade_amount <= max_trade_size,
            VaultError::TradeSizeExceeded
        );

        // Check maximum loss limit
        let current_loss: u64 = vault.total_deposited
            .saturating_sub(vault.balance);

        let max_loss:u64  = vault.total_deposited
            .checked_mul(vault.risk_params.max_loss_pct as u64)
            .unwrap()
            .checked_div(100)
            .unwrap();

        require!(
            current_loss <= max_loss,
            VaultError::MaxLossExceeded
        );

        // Check drawdown limit
        let curremt_drawdown: u64 = vault.stats.peak_balance
            .saturating_sub(vault.balance);
        let max_drawdown: u64 = vault.stats.peak_balance
            .checked_mul(vault.risk_params.max_drawdown_pct as u64)
            .unwrap()
            .checked_div(100)
            .unwrap();

        require!(
            curremt_drawdown <= max_drawdown,
            VaultError::MaxDrawdownExceeded
        );

        Ok(())
    }

    /// Update peak balance (for high-water mark tracking)
    pub fn update_peak_balance(vault: &mut CopierVault) {
        if vault.balance > vault.stats.peak_balance {
            vault.stats.peak_balance = vault.balance;
        }
    }
}