use crate::state::config::Config;
use crate::state::risk_config::RiskConfig;
use crate::errors::VaultError;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct EmergencyCleanup<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [Config::SEED],
        bump = config.bump,
        has_one = authority @ VaultError::UnauthorizedAccess,
        close = authority
    )]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [RiskConfig::SEED],
        bump = risk_config.bump,
        has_one = authority @ VaultError::UnauthorizedAccess,
        close = authority
    )]
    pub risk_config: Account<'info, RiskConfig>,
}

pub fn handler(_ctx: Context<EmergencyCleanup>) -> Result<()> {
    msg!("🔥 Emergency Cleanup: Config and RiskConfig accounts closed.");
    Ok(())
}
