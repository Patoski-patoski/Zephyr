
use anchor_lang::prelude::*;

/// Fee configuration for the protocol
/// Controls platform and trader fee percentages, and where fees are collected

#[account]
#[derive(InitSpace)]
pub struct FeeConfig {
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

    /// Wallet address where platform fees are collected
    /// Can be updated to migrate from simple wallet -> multisig -> DAO treasury
    pub fee_wallet: Pubkey,

    /// Authrity: who can update this config
    /// Should be founder initially, then multisg, then DAO
    pub authority: Pubkey,

    /// PDA bump seed
    pub bump: u8,

}

impl FeeConfig {
    /// Seed for derviving the Feeconfig PDA
    pub const SEED: &'static [u8] = b"fee_config";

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
        let config: FeeConfig = FeeConfig {
            platform_fee_bps: 2000, // 20%
            trader_fee_bps: 8000, // 80%
            max_success_fee_bps: 5000,
            max_volume_fee_bps: 100,
            fee_wallet: Pubkey::default(),
            authority: Pubkey::default(),
            bump: 0
        };

        assert!(config.validate_fee_split());
    }

    #[test]
    fn test_fee_calculations() {
        let config: FeeConfig = FeeConfig {
            platform_fee_bps: 2000, // 20%
            trader_fee_bps: 8000, // 80%
            max_success_fee_bps: 5000,
            max_volume_fee_bps: 100,
            fee_wallet: Pubkey::default(),
            authority: Pubkey::default(),
            bump: 0
        };

        let total_fee: u64 = 1_000_000; // 1 SOL in lamports

        let plaform_fee: u64 = config.calculate_trader_fee(total_fee).unwrap();
        let trader_fee: u64 = config.calculate_platform_fee(total_fee).unwrap();

        assert_eq!(plaform_fee, 200_000); // 0.2 SOL
        assert_eq!(trader_fee, 800_000); // 0.8 SOL
        assert_eq!(plaform_fee + trader_fee, total_fee);
    }

}