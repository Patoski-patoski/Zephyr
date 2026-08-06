// smart_contract/programs/zephyr/src/instructions/initialize_config.rs

use crate::errors::VaultError;
use crate::state::config::Config;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Config::INIT_SPACE,
        seeds = [Config::SEED],
        bump
    )]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

#[allow(clippy::too_many_arguments)]
pub fn handler(
    ctx: Context<InitializeConfig>,
    platform_fee_bps: u16,
    trader_fee_bps: u16,
    max_success_fee_bps: u16,
    max_volume_fee_bps: u16,
    min_volume_fee_bps: u16,
    fee_wallet: Pubkey,
    admin: Pubkey,
    atomic_threshold: u16,
    slot_grace_window: u8,
    protocol_version: u8,
    trusted_executor: Pubkey,
) -> Result<()> {
    // Validate fee split
    if platform_fee_bps + trader_fee_bps != 10000 {
        return Err(VaultError::InvalidFeeConfig.into());
    }

    // Validate min <= max
    if min_volume_fee_bps > max_volume_fee_bps {
        return Err(VaultError::InvalidFeeConfig.into());
    }

    let config: &mut Account<'_, Config> = &mut ctx.accounts.config;
    config.platform_fee_bps = platform_fee_bps;
    config.trader_fee_bps = trader_fee_bps;
    config.max_success_fee_bps = max_success_fee_bps;
    config.max_volume_fee_bps = max_volume_fee_bps;
    config.min_volume_fee_bps = min_volume_fee_bps;
    config.fee_wallet = fee_wallet;
    config.authority = ctx.accounts.authority.key();
    config.bump = ctx.bumps.config;
    config.admin = admin;
    config.atomic_threshold = atomic_threshold;
    config.slot_grace_window = slot_grace_window;
    config.protocol_version = protocol_version;
    config.trusted_executor = trusted_executor;
    Ok(())
}
