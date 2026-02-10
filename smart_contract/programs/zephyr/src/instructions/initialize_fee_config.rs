// smart_contract/programs/zephyr/src/instructions/initialize_fee_config.rs

use anchor_lang::prelude::*;
use crate::state::fee_config::FeeConfig;
use crate::errors::VaultError;

/// Initialize the global FeeConfig PDA
/// This should only be called once during protocol deployment
#[derive(Accounts)]
pub struct InitializeFeeConfig<'info> {
    /// The protocol authority (founder initially, DAO later)
    #[account(mut)]
    pub authority: Signer<'info>,
    
    /// The FeeConfig PDA to create
    #[account(
        init,
        payer = authority,
        space = 8 + FeeConfig::INIT_SPACE,
        seeds = [FeeConfig::SEED],
        bump
    )]
    pub fee_config: Account<'info, FeeConfig>,
    
    /// System program
    pub system_program: Program<'info, System>,
}

/// Initialize the FeeConfig with initial values
pub fn handler(
    ctx: Context<InitializeFeeConfig>,
    platform_fee_bps: u16,
    trader_fee_bps: u16,
    max_success_fee_bps: u16,
    max_volume_fee_bps: u16,
    fee_wallet: Pubkey,
) -> Result<()> {
    let fee_config = &mut ctx.accounts.fee_config;
    
    // Validate fee split adds up to 100%
    require!(
        platform_fee_bps + trader_fee_bps == 10000,
        VaultError::InvalidFeeConfig
    );
    
    // Validate max fees are reasonable (can't exceed 100%)
    require!(
        max_success_fee_bps <= 10000,
        VaultError::InvalidFeeConfig
    );
    require!(
        max_volume_fee_bps <= 10000,
        VaultError::InvalidFeeConfig
    );
    
    // Initialize the config
    fee_config.platform_fee_bps = platform_fee_bps;
    fee_config.trader_fee_bps = trader_fee_bps;
    fee_config.max_success_fee_bps = max_success_fee_bps;
    fee_config.max_volume_fee_bps = max_volume_fee_bps;
    fee_config.fee_wallet = fee_wallet;
    fee_config.authority = ctx.accounts.authority.key();
    fee_config.bump = ctx.bumps.fee_config;
    
    msg!("✅ FeeConfig initialized:");
    msg!("  Platform fee: {} bps ({}%)", platform_fee_bps, platform_fee_bps as f64 / 100.0);
    msg!("  Trader fee: {} bps ({}%)", trader_fee_bps, trader_fee_bps as f64 / 100.0);
    msg!("  Fee wallet: {}", fee_wallet);
    msg!("  Authority: {}", ctx.accounts.authority.key());
    
    Ok(())
}