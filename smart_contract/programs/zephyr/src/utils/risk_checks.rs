use anchor_lang::prelude::*;
use crate::state::copier_vault::*;
use crate::errors::VaultError;

/// Risk management utilities
pub struct RiskChecker;

impl RiskChecker {
    /// Check if a trade is allowed based on risk parameters (Immutable Invariants)
    pub fn validate_trade(
        vault: &CopierVault,
        trade_amount: u64,
    ) -> Result<()> {
        // 1. Check if vault is paused
        require!(!vault.is_paused, VaultError::CopierVaultPaused);

        // 2. Trade Size Check (percentage of current balance)
        let max_trade_size: u64 = vault.balance
            .checked_mul(vault.risk_params.max_trade_size_pct as u64)
            .and_then(|val: u64| -> Option<u64> { val.checked_div(100) })
            .ok_or(VaultError::MathOverflow)?;

        require!(
            trade_amount <= max_trade_size,
            VaultError::TradeSizeExceeded
        );

        // 3. Max Loss Check (Absolute loss relative to total deposits)
        let current_loss: u64 = vault.total_deposited
            .saturating_sub(vault.balance);

        let max_loss:u64 = vault.total_deposited
            .checked_mul(vault.risk_params.max_loss_pct as u64)
            .and_then(|val: u64| -> Option<u64> { val.checked_div(100) })
            .ok_or(VaultError::MathOverflow)?;

        require!(
            current_loss <= max_loss,
            VaultError::MaxLossExceeded
        );

        // 4. Drawdoen Check (Loss relatice to the high-water mark/peak)
        let current_drawdown: u64 = vault.stats.peak_balance
            .saturating_sub(vault.balance);
        let max_drawdown: u64 = vault.stats.peak_balance
            .checked_mul(vault.risk_params.max_drawdown_pct as u64)
            .and_then(|val: u64 | -> Option<u64> { val.checked_div(100) })
            .ok_or(VaultError::MathOverflow)?;

        require!(
            current_drawdown <= max_drawdown,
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