// smart_contract/programs/zephyr/src/state/master_vault.rs

use super::position_types::{PositionData, MAX_ACTIVE_POSITIONS};
use anchor_lang::prelude::*;

// Master Exexution Vault - The Only way masters can execute copy-triggering trades
// this vault has no provate key and can only execute via program instructions
#[account]
#[derive(InitSpace)]
pub struct MasterExecutionVault {
    /// The master trader who owns this vault
    pub master_wallet: Pubkey,

    /// Net Asset Value in lamports
    pub nav_lamports: u64,

    // Fee configuration
    pub success_fee_percent: u16, // Basis points (2000 = 20%)
    pub volume_fee_percent: u16,  // Basis point (50 = 0.5%)

    // Performance tracking
    pub total_volume: u64,
    pub total_fees_earned: u64,
    pub total_trades: u32,

    /// Vault status
    pub is_paused: bool,

    /// Time created
    pub created_at: i64,

    /// PDA bump seed
    pub bump: u8,

    // Fields for position tracking
    /// position counter. (increments on each. new postion)
    pub position_counter: u64,

    /// Multi-position ledger. Each slot can independently hold an asset
    /// (USDC, JUP, TRUMP, etc.). A slot is `is_active()` when its state is
    /// `Open` or `PartialClosed` and its `asset_mint` is non-zero.
    pub active_positions: [PositionData; MAX_ACTIVE_POSITIONS],

    pub total_realized_profit: i64,

    /// progit taking parameters
    pub take_profit_trigger_bps: u16, // e.g 10000 = 100%
    pub take_profit_sell_bps: u16, // e.g 5000 = 50%

    /// High-water mark for fee calculation
    pub high_water_mark: u64,

    /// Stop-loss trigger threshold in basis points (0 = disabled)
    pub stop_loss_trigger_bps: u16,

    /// Percentage of position to sell when stop-loss triggers (bps, max 10000)
    pub stop_loss_sell_bps: u16,

    /// Whether stop-loss has already been triggered (prevents re-trigger)
    pub stop_loss_triggered: bool,

    /// Number of active copier vaults (for execution path: atomic vs slot)
    /// Incremented on initialize_copier_vault; decremented when copier vault is closed
    pub active_copier_count: u32,

    /// Bitmask of off-chain criteria verified by the admin.
    /// Use the constants in `verified_flags` module to read/write.
    /// Only the TierConfig admin can modify via `set_verified_flags`.
    pub verified_flags: u8,

    /// Master's currently active tier (1–5, starts at 1 = Community Trader).
    /// Updated immediately on upgrade; only updated after admin approval on downgrade.
    pub current_tier: u8,

    /// When a downgrade is detected, the new lower tier is staged here.
    /// Zero = no downgrade pending.
    /// The current tier (and its fee split) remains active until admin
    /// calls approve_tier_downgrade.
    pub pending_downgrade_tier: u8,

    /// Slot at which current_tier was last confirmed (upgrade or approved downgrade).
    /// Used by the leaderboard to display how long a master has held their tier.
    pub tier_confirmed_slot: u64,
}

#[event]
pub struct VaultCreatedEvent {
    /// Master vault address (Some if master, None if copier)
    pub master_vault: Option<Pubkey>,

    /// Copier vault address (Some if copier, None if master)
    pub copier_vault: Option<Pubkey>,

    /// Master wallet address (for master vaults)
    pub master_wallet: Option<Pubkey>,

    /// Copier wallet address (for copier vaults)
    pub copier_wallet: Option<Pubkey>,

    /// Timestamp pf creation
    pub timestamp: i64,
}
