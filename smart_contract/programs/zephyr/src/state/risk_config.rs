// smart_contract/programs/zephyr/src/state/risk_config.rs
//
// Week 7: Protocol-level risk caps. Copier vaults must validate against these.
// Protocol-level risk configuration PDA.
// Singleton account owned by the protocol admin.
// All vault-level risk parameters are validated against these caps.

use anchor_lang::prelude::*;

/// Protocol-wide risk configuration.
/// PDA seed: b"risk_config"
#[account]
#[derive(InitSpace)]
pub struct RiskConfig {
    /// Protocol admin — only this key may update RiskConfig or trigger emergency ops.
    pub admin: Pubkey,
    /// Global max drawdown cap (e.g., 80 = 80%). User cannot set higher.
    pub max_drawdown_cap_pct: u8,

    // ── Position Size Caps ───────────────────────────────────────────────
    /// Maximum allowed single-trade allocation as % of vault balance.
    /// e.g. 20 = copiers cannot set max_trade_size_pct above 20%.
    /// Global max trade size cap (e.g., 30 = 30%). User cannot set higher.
    pub max_trade_size_cap_pct: u8,

    /// Absolute maximum daily loss % cap across all vaults (basis points).
    /// e.g. 2000 = no vault may sustain more than 20% loss in one day.
    pub max_daily_loss_bps_cap: u16,

    /// Maximum stop-loss trigger threshold (basis points).
    /// e.g. 3000 = stop-loss triggers cannot be set looser than 30%.
    pub max_stop_loss_bps_cap: u16,

    /// Minimum required stop-loss (e.g., 5 = 5%). User cannot set lower.
    pub min_stop_loss_pct: u8,

    /// Minimum deposit (e.g., 0.1 SOL = 100_000_000 lamports)
    pub min_vault_deposit_lamports: u64,

    /// When true, admin may call emergency_withdraw on any copier vault.
    /// When true, admin can pause risky trades via emergency_override
    pub emergency_risk_override: bool,

    /// When true, all new copy-trade opens are blocked protocol-wide.
    pub global_pause: bool,

    /// Unix timestamp of last update.
    pub updated_at: i64,

    /// Who can update risk caps (update_risk_config)
    pub authority: Pubkey,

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
