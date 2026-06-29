// smart_contract programs/zephyr/src/state/copier_vault.rs

// Copier vault now link to Master execution vault, not master wallet
use super::position_types::{PositionData, MAX_ACTIVE_POSITIONS};
use anchor_lang::prelude::*;
use serde::{Deserialize, Serialize};

/// Represents a copier's vault.
/// CRITICAL: Links to Master Execution vault PDA. not master wallet  

#[account]
#[derive(InitSpace)]
pub struct CopierVault {
    /// The copier who owns this vault
    pub copier: Pubkey,

    /// CRITICAL: Master execution Vault PDA (Not master wallet)
    /// This ensures copiers only mirror vault-executed trades
    pub master_vault: Pubkey,

    /// Current balance (in lamports for SOL, or token amount)
    pub balance: u64,

    /// Total amount deposited (for PnL calculation)
    pub total_deposited: u64,

    /// Risk management parameters
    pub risk_params: RiskParams,

    /// Perfromance tracking
    pub stats: VaultStats,

    /// Vault status
    pub is_paused: bool,

    /// Time Created
    pub created_at: i64,

    /// Bump seed for PDA derivation
    pub bump: u8,

    /// Last synced master position ID
    pub last_synced_position_id: u64,

    /// Multi-position ledger. Each slot independently mirrors a master
    /// position by `asset_mint`. A slot is `is_active()` when its state
    /// is `Open` or `PartialClosed` and its `asset_mint` is non-zero.
    pub active_positions: [PositionData; MAX_ACTIVE_POSITIONS],

    /// Profit-taking parameters (can override master's to be stricter)
    pub take_profit_trigger_bps: u16,
    pub take_profit_sell_bps: u16,

    /// Re-entry configuration
    pub copy_active: bool,
    pub allow_reentry_after_full_exit: bool,

    /// Performance tracking
    pub total_realized_profit: i64,
    pub high_water_mark: u64,

    // ----------------------------------------------------------
    // Week 7: Risk Parameter System - Daily Loss Tracking
    // ----------------------------------------------------------
    /// Accumulated loss in the current 24-hour window (in lamports).
    /// Reset to 0 when the current unis timestamp exceeds
    /// `daily_loss_reset_timestamp + 86400`.
    pub daily_loss_lamports: u64,

    /// Unix timestamp marking the start of the current loss window.
    /// Initialised to `created_at`; advanced by 86400 seconds each day
    pub daily_loss_reset_timestamp: i64,

    /// Maximum daily loss as basis points of `total_deposited`
    /// (e.g. 500 = 5 %). 0 = feature disabled.
    /// Set by the copier; validated against `RiskConfig` caps on creation.
    pub daily_loss_limit_bps: u16,

    /// Custom stop-loss threshold as basis point of `total_deposited`
    /// (e.g 1500 = 15 %). 0 = feature disabled
    /// When the vault's cumulative loss exceeds this the stop-loss
    /// instruction will pause the vault automatically
    pub stop_loss_trigger_bps: u16,

    /// Percentage of position to sell when stop-loss trigger fires (basis points).
    /// e.g. 10000 = 100% (full exit).
    pub stop_loss_sell_bps: u16,

    /// Guard flag: set to true after stop-loss fires, reset on new position.
    /// Mirrors profit_taken pattern so both triggers are mutually exclusive.
    pub stop_loss_triggered: bool,

    /// Vault balance captured at the start of the current trading day.
    /// Reset each time `last_day_reset` is more than 86 400 seconds old.
    pub daily_loss_start_balance: u64,

    /// Unix timestamp of the last daily-reset check.
    pub last_day_reset: i64,
}

/// Risk management parameters (set by copier)
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Serialize, Deserialize, InitSpace)]
#[serde(rename_all = "camelCase")]
pub struct RiskParams {
    /// Maximum loss as percentage (e.g., 20 = 20%)
    pub max_loss_pct: u8,

    /// Maximum trade size as percentage (e.g., 10 = 10%)
    pub max_trade_size_pct: u8,

    /// Maximum drawdown percentage
    pub max_drawdown_pct: u8,
}

/// Vault performance statistics
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace)]
pub struct VaultStats {
    /// Highest balance reached (for high-water mark)
    pub peak_balance: u64,

    /// Total number of trades executed
    pub total_trades: u32,

    /// number of winning trades
    pub winning_trades: u32,

    /// accumulated fees owed to master
    pub fees_owed: u64,

    /// copy count
    pub copy_count: u32,

    /// Allocation percentage
    pub allocation_percentage: u32,
}
