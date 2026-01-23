// smart_contract programs/zephyr/src/state/vault.rs

use anchor_lang::prelude::*;
use serde::{ Deserialize, Serialize };

/// Represents a copy trading vault.
/// Each vault is a 1:1 relationship between a copier and master trader

#[account]
#[derive(InitSpace)]
pub struct Vault {
    /// The copier who owns this vault
    pub copier: Pubkey,

    /// The master trader being copied
    pub master: Pubkey,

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

    /// Bump seed for PDA derivation
    pub bump: u8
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
    /// highest balance reached (for high-water mark)
    pub peak_balance: u64,

    /// Total number of trades executed
    pub total_trades: u32,

    /// number of winning trades
    pub winning_trades: u32,

    /// accumulated fees owed to master
    pub fees_owed: u64,
}


impl Vault {
    /// Space needed for this account (for rent calculation)
    pub const LEN: usize = 8 + // discriminator
        32 + // copier pubkey
        32 + // master pubkey
        8  + // balance
        8  + // total_deposited
        3  + // risk_params (3 u8s)
        8 + 4 + 4 + 8 + // stats
        1 +  // is paused
        1; // bump
}