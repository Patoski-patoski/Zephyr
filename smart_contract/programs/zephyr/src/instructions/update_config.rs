// smart_contract/programs/zephyr/src/instructions/update_config.rs

use anchor_lang::prelude::*;
use crate::state::Config;
use crate::errors::VaultError;

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        mut,
        seeds = [Config::SEED],
        bump = config.bump,
        has_one = admin @ VaultError::UnauthorizedAccess // Ensure only the admin can update
    )]
    pub config: Account<'info, Config>,
}

pub fn handler(
    ctx: Context<UpdateConfig>,
    platform_fee_bps: Option<u16>,
    trader_fee_bps: Option<u16>,
    max_success_fee: Option<u16>,
    max_volume_fee: Option<u16>,
    max_risk_pct: Option<u8>,
    new_admin: Option<Pubkey>,
) -> Result<()> {
    let config: &mut Account<'_, Config> = &mut ctx.accounts.config;

    if let Some(value) = platform_fee_bps {
        config.platform_fee_bps = value;
    }
    if let Some(value) = trader_fee_bps {
        config.trader_fee_bps = value;
    }
    if let Some(value) = max_success_fee {
        config.max_success_fee = value;
    }
    if let Some(value) = max_volume_fee {
        config.max_volume_fee = value;
    }
    if let Some(value) = max_risk_pct {
        config.max_risk_pct = value;
    }
    if let Some(value) = new_admin {
        config.admin = value;
    }

    Ok(())
}
