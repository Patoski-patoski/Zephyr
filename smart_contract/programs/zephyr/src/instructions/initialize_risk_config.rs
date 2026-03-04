// smart_contract/programs/zephyr/src/instructions/initialize_risk_config.rs
// Week 7: RiskConfig PDA - protocol-level risk caps

use crate::errors::VaultError;
use crate::state::risk_config::RiskConfig;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct InitializeRiskConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + RiskConfig::INIT_SPACE,
        seeds = [RiskConfig::SEED],
        bump
    )]
    pub risk_config: Account<'info, RiskConfig>,

    pub system_program: Program<'info, System>,
}

#[allow(clippy::too_many_arguments)]
pub fn handler(
    ctx: Context<InitializeRiskConfig>,
    max_drawdown_cap_pct: u8,
    max_trade_size_cap_pct: u8,
    max_daily_loss_bps_cap: u16,
    max_stop_loss_bps_cap: u16,
    min_stop_loss_pct: u8,
    min_vault_deposit_lamports: u64,
    admin: Pubkey,
) -> Result<()> {
    require!(
        max_drawdown_cap_pct > 0 && max_drawdown_cap_pct <= 100,
        VaultError::InvalidRiskParams
    );
    require!(
        max_trade_size_cap_pct > 0 && max_trade_size_cap_pct <= 100,
        VaultError::InvalidRiskParams
    );
    require!(
        min_stop_loss_pct > 0 && min_stop_loss_pct <= 100,
        VaultError::InvalidRiskParams
    );

    let risk_config = &mut ctx.accounts.risk_config;
    let clock = Clock::get()?;

    risk_config.max_drawdown_cap_pct = max_drawdown_cap_pct;
    risk_config.max_trade_size_cap_pct = max_trade_size_cap_pct;
    risk_config.max_daily_loss_bps_cap = max_daily_loss_bps_cap;
    risk_config.max_stop_loss_bps_cap = max_stop_loss_bps_cap;
    risk_config.min_stop_loss_pct = min_stop_loss_pct;
    risk_config.min_vault_deposit_lamports = min_vault_deposit_lamports;
    risk_config.emergency_risk_override = false;
    risk_config.global_pause = false;
    risk_config.authority = ctx.accounts.authority.key();
    risk_config.admin = admin;
    risk_config.updated_at = clock.unix_timestamp;
    risk_config.bump = ctx.bumps.risk_config;

    msg!(
        "RiskConfig initialized: drawdown cap {}%, trade size cap {}%",
        max_drawdown_cap_pct,
        max_trade_size_cap_pct
    );
    Ok(())
}
