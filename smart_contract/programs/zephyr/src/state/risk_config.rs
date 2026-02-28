// smart_contract/programs/zephyr/src/state/risk_config.rs
//
// Week 7: Protocol-level risk caps. Copier vaults must validate against these.

use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct RiskConfig {
    /// Global max drawdown cap (e.g., 80 = 80%). User cannot set higher.
    pub max_drawdown_cap_pct: u8,

    /// Global max trade size cap (e.g., 30 = 30%). User cannot set higher.
    pub max_trade_size_cap_pct: u8,

    /// Minimum required stop-loss (e.g., 5 = 5%). User cannot set lower.
    pub min_stop_loss_pct: u8,

    /// Minimum deposit (e.g., 0.1 SOL = 100_000_000 lamports)
    pub min_vault_deposit_lamports: u64,

    /// When true, admin can pause risky trades via emergency_override
    pub emergency_risk_override: bool,

    /// Who can update risk caps (update_risk_config)
    pub authority: Pubkey,

    /// Who can trigger emergency override (emergency_override)
    pub admin: Pubkey,

    // PDA bump seed
    pub bump: u8,
}

impl RiskConfig {
    pub const SEED: &'static [u8] = b"risk_config";
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_risk_config_seed() {
        assert_eq!(RiskConfig::SEED, b"risk_config");
    }

    #[test]
    fn test_risk_config_init_space() {
        let _ = RiskConfig::INIT_SPACE;
    }
}
