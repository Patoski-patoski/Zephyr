// smart_contract/programs/zephyr/src/state/master_vault.rs

use anchor_lang::prelude::*;

// Master Exexution Vault - The Only way masters can execute copy-triggering trades
// this vault has no provate key and can only execute via program instructions
#[account]
#[derive(InitSpace)]
pub struct MasterExecutionVault {
    /// The master trader who owns this vault
    pub master_wallet: Pubkey,

    /// Total deposits
    pub total_deposits: u64,

    // Fee configuration
    pub success_fee_percent: u16,   // Basis points (2000 = 20%)
    pub volume_fee_percent: u16,   // Basis point (50 = 0.5%)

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
}

impl MasterExecutionVault {
    /// Maximum fee percentages (Immutable Invariants)
    /// Hardcoded to prevent governance or masters from exceeding protocol limits.
    pub const MAX_SUCCESS_FEE: u16 = 5000;  // 50%
    pub const MAX_VOLUME_FEE: u16 = 1000;  // 1000bps = 10%
}

#[event]
pub struct VaultCreatedEvent {
    /// Master vault address (Some if master, None if copier)
    pub master_vault: Option<Pubkey>,

    /// Copier vault address (Some if copier, None if master)
    pub copier_vault:  Option<Pubkey>,

    /// Master wallet address (for master vaults)
    pub master_wallet: Option<Pubkey>,

    /// Copier wallet address (for copier vaults)
    pub copier_wallet: Option<Pubkey>,

    /// Timestamp pf creation
    pub timestamp: i64
}