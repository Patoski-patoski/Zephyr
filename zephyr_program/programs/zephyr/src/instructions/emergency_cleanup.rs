use crate::state::config::Config;
use crate::state::risk_config::RiskConfig;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct EmergencyCleanup<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    /// CHECK: We are manually closing this account because deserialization fails due to size mismatch.
    /// We verify it is the correct PDA and owned by our program.
    #[account(
        mut,
        seeds = [Config::SEED],
        bump,
        owner = crate::ID,
    )]
    pub config: UncheckedAccount<'info>,

    /// CHECK: We are manually closing this account because deserialization fails due to size mismatch.
    /// We verify it is the correct PDA and owned by our program.
    #[account(
        mut,
        seeds = [RiskConfig::SEED],
        bump,
        owner = crate::ID,
    )]
    pub risk_config: UncheckedAccount<'info>,
}

pub fn handler(ctx: Context<EmergencyCleanup>) -> Result<()> {
    // Manually close the config account and return lamports to authority
    let config_info = ctx.accounts.config.to_account_info();
    let auth_info = ctx.accounts.authority.to_account_info();
    
    let config_lamports = config_info.lamports();
    **config_info.lamports.borrow_mut() = 0;
    **auth_info.lamports.borrow_mut() = auth_info.lamports().checked_add(config_lamports).unwrap();

    // Manually close the risk_config account and return lamports to authority
    let risk_info = ctx.accounts.risk_config.to_account_info();
    let risk_lamports = risk_info.lamports();
    **risk_info.lamports.borrow_mut() = 0;
    **auth_info.lamports.borrow_mut() = auth_info.lamports().checked_add(risk_lamports).unwrap();

    msg!("🔥 Emergency Cleanup: Config and RiskConfig accounts closed manually.");
    Ok(())
}
