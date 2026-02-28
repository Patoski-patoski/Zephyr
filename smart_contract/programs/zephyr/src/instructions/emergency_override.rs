// smart_contract/programs/zephyr/src/instructions/emergency_override.rs
// Week 7: Admin-only emergency toggle for risky trades

use anchor_lang::prelude::*;
use crate::state::risk_config::RiskConfig;
use crate::errors::VaultError;

#[derive(Accounts)]
pub struct EmergencyOverride<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        mut,
        seeds = [RiskConfig::SEED],
        bump = risk_config.bump,
        has_one = admin @ VaultError::UnauthorizedAccess
    )]
    pub risk_config: Account<'info, RiskConfig>,
}

pub fn handler(ctx: Context<EmergencyOverride>, enable: bool) -> Result<()> {
    let risk_config = &mut ctx.accounts.risk_config;
    risk_config.emergency_risk_override = enable;
    msg!(
        "Emergency risk override {}",
        if enable { "ENABLED" } else { "DISABLED" }
    );
    Ok(())
}
