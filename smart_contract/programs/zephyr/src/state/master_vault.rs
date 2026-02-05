// smart_contract/programs/zephyr/src/state/master_vault.rs

use anchor_lang::prelude::*;

// Master Exexution Vault - The Only way masters can execute copy-triggering trades
// this vault has no provate key and can only execute via program instructions
#[account]
#[derive(InitSpace)]
pub struct MasterExecutionVault {
    /// The master trader who owns this vault
    pub master_wallet: Pubkey,

    // Fee configuration
    pub success_fe_percent: u16,   // Basis points (2000 = 20%)
    pub volume_fee_percent: u16,   // Basis point (50 = 0.5%)

    // Performance tracking
    pub total_volume: u64,
    pub total_fees_earned: u64,
    pub total_trades: u32,

    /// Vault status
    pub is_paused: bool,

    /// PDA bump seed
    pub bump: u8,
}

impl MasterExecutionVault {
    /// Maximum fee percentages (Immutable Invariants)
    /// Hardcoded to prevent governance or masters from exceeding protocol limits.
    pub const MAX_SUCCESS_FEE: u16 = 5000;  // 50% [cite: 57, 78]
    pub const MAX_VOLUME_FEE: u16 = 10000;  // 10% [cite: 57, 78]
}