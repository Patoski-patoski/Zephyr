// smart_contract/programs/zephyr/src/instructions/initialize_config.rs

use anchor_lang::prelude::*;
use crate::state::Config;

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = admin,
        space = 8 + Config::INIT_SPACE,
        seeds = [Config::SEED],
        bump
    )]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<InitializeConfig>,
    platform_fee_bps: u16,
    trader_fee_bps: u16,
    max_success_fee: u16,
    max_volume_fee: u16,
    max_risk_pct: u8,
) -> Result<()> {
    let config: &mut Account<'_, Config> = &mut ctx.accounts.config;
    config.platform_fee_bps = platform_fee_bps;
    config.trader_fee_bps = trader_fee_bps;
    config.max_success_fee = max_success_fee;
    config.max_volume_fee = max_volume_fee;
    config.max_risk_pct = max_risk_pct;
    config.admin = ctx.accounts.admin.key();
    config.bump = ctx.bumps.config;
    Ok(())
}
