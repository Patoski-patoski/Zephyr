// smart_contract/programs/zephyr/src/instructions/emergency_override.rs
// Week 7: Admin-only toggle for global emergency risk override.

use anchor_lang::prelude::*;
use crate::state::risk_config::RiskConfig;
use crate::errors::VaultError;

#[derive(Accounts)]
pub struct EmergencyOverride<'info> {
    /// Protocol admin (must match RiskConfig.admin).
    #[account(
        mut,
        constraint = risk_config.admin == admin.key() @ VaultError::UnauthorizedAccess
    )]
    pub admin: Signer<'info>,

    /// Protocol risk config to update.
    #[account(
        mut,
        seeds = [RiskConfig::SEED],
        bump = risk_config.bump,
    )]
    pub risk_config: Account<'info, RiskConfig>,
}

pub fn handler(ctx: Context<EmergencyOverride>, enable: bool) -> Result<()> {
    let risk_config = &mut ctx.accounts.risk_config;
    risk_config.emergency_risk_override = enable;
    
    msg!(
        "🚨 Emergency risk override {}",
        if enable { "ENABLED" } else { "DISABLED" }
    );
    
    Ok(())
}
