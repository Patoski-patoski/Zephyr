// smart_contract/programs/zephyr/src/instructions/update_config.rs

use crate::errors::VaultError;
use crate::state::config::Config;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [Config::SEED],
        bump = config.bump,
        has_one = authority @ VaultError::UnauthorizedAccess // Ensure only the authority can update
    )]
    pub config: Account<'info, Config>,
}

#[allow(clippy::too_many_arguments)]
pub fn handler(
    ctx: Context<UpdateConfig>,
    platform_fee_bps: Option<u16>,
    trader_fee_bps: Option<u16>,
    max_success_fee_bps: Option<u16>,
    max_volume_fee_bps: Option<u16>,
    min_volume_fee_bps: Option<u16>,
    fee_wallet: Option<Pubkey>,
    new_authority: Option<Pubkey>,
    admin: Option<Pubkey>,
    atomic_threshold: Option<u16>,
    slot_grace_window: Option<u8>,
    protocol_version: Option<u8>,
    trusted_executor: Option<Pubkey>,
) -> Result<()> {
    let config: &mut Account<'_, Config> = &mut ctx.accounts.config;

    let mut new_platform_fee_bps: u16 = config.platform_fee_bps;
    let mut new_trader_fee_bps: u16 = config.trader_fee_bps;

    if let Some(value) = platform_fee_bps {
        new_platform_fee_bps = value;
    }
    if let Some(value) = trader_fee_bps {
        new_trader_fee_bps = value;
    }

    if new_platform_fee_bps + new_trader_fee_bps != 10000 {
        return Err(VaultError::InvalidFeeConfig.into());
    }

    config.platform_fee_bps = new_platform_fee_bps;
    config.trader_fee_bps = new_trader_fee_bps;

    if let Some(value) = max_success_fee_bps {
        config.max_success_fee_bps = value;
    }
    if let Some(value) = max_volume_fee_bps {
        config.max_volume_fee_bps = value;
    }
    if let Some(value) = min_volume_fee_bps {
        config.min_volume_fee_bps = value;
    }

    // Validate min <= max after updates
    if config.min_volume_fee_bps > config.max_volume_fee_bps {
        return Err(VaultError::InvalidFeeConfig.into());
    }

    if let Some(value) = fee_wallet {
        config.fee_wallet = value;
    }
    if let Some(value) = new_authority {
        config.authority = value;
    }
    if let Some(value) = admin {
        config.admin = value;
    }
    if let Some(v) = atomic_threshold {
        config.atomic_threshold = v;
    }
    if let Some(v) = slot_grace_window {
        config.slot_grace_window = v;
    }
    if let Some(v) = protocol_version {
        config.protocol_version = v;
    }
    if let Some(v) = trusted_executor {
        config.trusted_executor = v;
    }

    Ok(())
}
