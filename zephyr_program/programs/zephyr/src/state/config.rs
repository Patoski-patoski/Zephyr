// zephyr_program/programs/zephyr/src/state/config.rs/programs/zephyr/src/state/config.rs

use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Config {
    /// Platform's share of fees in basis points (e.g., 2000 = 20%)
    pub platform_fee_bps: u16,

    /// Master trader's share of fees in basis points (e.g., 8000 = 80%)
    /// Note: platform_fees_bps + trader_fee_bps should = 10000 (100%)
    pub trader_fee_bps: u16,

    /// Maximum success fee a master can charge (basis points)
    /// E.g., 5000 = 50% max success fee
    pub max_success_fee_bps: u16,

    /// Maximum volume fee a master can charge (basis points)
    /// E.g., 100 = 1% max volume fee
    pub max_volume_fee_bps: u16,

    /// Minimum volume fee a master can charge (basis points)
    /// E.g., 50 = 0.50% min volume fee
    pub min_volume_fee_bps: u16,

    /// Wallet address where platform fees are collected
    /// Can be updated to migrate from simple wallet -> multisig -> DAO treasury
    pub fee_wallet: Pubkey,

    /// Authrity: who can update this config
    /// Should be founder initially, then multisg, then DAO
    pub authority: Pubkey,

    /// PDA bump seed
    pub bump: u8,

    /// Admin public key, who can update the config
    pub admin: Pubkey,

    // --- Execution Architecture Spec (Atomic Fan-Out + Slot-Level) ---
    /// Max copiers for atomic execution path (e.g. 20–30); above this use slot path
    pub atomic_threshold: u16,
    /// Max slots allowed for copier execution after master (slot path)
    pub slot_grace_window: u8,
    /// Protocol version for upgrades
    pub protocol_version: u8,

    // ── Oracle Executor Whitelist ─────────────────────────────────────────
    // The only wallet permitted to call trigger_profit_take and
    // trigger_stop_loss. Must be your backend keeper/executor service.
    // Rotate this key via update_config if the executor is compromised.
    // Set to Pubkey::default() to DISABLE both instructions entirely
    // (safe fallback if executor is compromised and you need time to rotate).
    pub trusted_executor: Pubkey,
}

impl Config {
    /// Seed for derviving the Config PDA
    pub const SEED: &'static [u8] = b"config";

    /// Validate that fee splits add up to 100%
    pub fn validate_fee_split(&self) -> bool {
        self.platform_fee_bps + self.trader_fee_bps == 10000
    }

    /// Calculate platform fee from total fee amount
    pub fn calculate_platform_fee(&self, total_fee: u64) -> Result<u64> {
        let platform_fee: u64 = (total_fee as u128)
            .checked_mul(self.platform_fee_bps as u128)
            .and_then(|val: u128| -> Option<u128> { val.checked_div_euclid(10000) })
            .and_then(|val: u128| -> Option<u64> { u64::try_from(val).ok() })
            .ok_or(error!(crate::errors::VaultError::MathOverflow))?;

        Ok(platform_fee)
    }

    /// Calculate trader fee from total fee amount
    pub fn calculate_trader_fee(&self, total_fee: u64) -> Result<u64> {
        let trader_fee: u64 = (total_fee as u128)
            .checked_mul(self.trader_fee_bps as u128)
            .and_then(|val: u128| -> Option<u128> { val.checked_div(10000) })
            .and_then(|val: u128| -> Option<u64> { u64::try_from(val).ok() })
            .ok_or(error!(crate::errors::VaultError::MathOverflow))?;

        Ok(trader_fee)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_fee_split_validation() {
        let config: Config = Config {
            platform_fee_bps: 2000, // 20%
            trader_fee_bps: 8000,   // 80%
            max_success_fee_bps: 5000,
            max_volume_fee_bps: 100,
            min_volume_fee_bps: 50,
            fee_wallet: Pubkey::default(),
            authority: Pubkey::default(),
            bump: 0,
            admin: Pubkey::default(),
            atomic_threshold: 25,
            slot_grace_window: 50,
            protocol_version: 1,
            trusted_executor: Pubkey::default(),
        };

        assert!(config.validate_fee_split());
    }

    #[test]
    fn test_fee_calculations() {
        let config: Config = Config {
            platform_fee_bps: 2000, // 20%
            trader_fee_bps: 8000,   // 80%
            max_success_fee_bps: 5000,
            max_volume_fee_bps: 100,
            min_volume_fee_bps: 50,
            fee_wallet: Pubkey::default(),
            authority: Pubkey::default(),
            bump: 0,
            admin: Pubkey::default(),
            atomic_threshold: 25,
            slot_grace_window: 50,
            protocol_version: 1,
            trusted_executor: Pubkey::default(),
        };

        let total_fee: u64 = 1_000_000; // 1 SOL in lamports

        let platform_fee: u64 = config.calculate_platform_fee(total_fee).unwrap();
        let trader_fee: u64 = config.calculate_trader_fee(total_fee).unwrap();

        assert_eq!(platform_fee, 200_000); // 0.2 SOL
        assert_eq!(trader_fee, 800_000); // 0.8 SOL
        assert_eq!(platform_fee + trader_fee, total_fee);
    }
}
