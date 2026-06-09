// smart_contract/programs/zephyr/src/instructions/initialize_master_vault.rs

use crate::errors::VaultError; // Import VaultError
use crate::state::config::Config;
use crate::state::master_vault::{MasterExecutionVault, VaultCreatedEvent};
use anchor_lang::prelude::*;

/// Initialize a Master Execution Vault for a master trader
/// THis vault enforces all copy trading rules and fee collection
#[derive(Accounts)]
pub struct InitializeMasterVault<'info> {
    /// The master trader creating their execution vault
    #[account(mut)]
    pub master: Signer<'info>,

    /// The Master Execution Vault PDA to create
    /// Derived from: ["master_vault", master.key()]
    #[account(
        init,
        payer = master,
        // 8 bytes for discriminator + macor-calculated space
        space = 8 + MasterExecutionVault::INIT_SPACE,
        seeds = [
            b"master_vault",
            master.key().as_ref(),
        ],
        bump
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

    #[account(
        seeds = [Config::SEED], // Use Config::SEED for Config account
        bump = config.bump
    )]
    pub config: Account<'info, Config>,

    pub system_program: Program<'info, System>,
}

/// Handler for initialize_master_vault instruction
pub fn handler(
    ctx: Context<InitializeMasterVault>,
    success_fee_percent: u16,
    volume_fee_percent: u16,
    take_profit_trigger_bps: u16,
    take_profit_sell_bps: u16,
) -> Result<()> {
    let master_vault: &mut Account<'_, MasterExecutionVault> = &mut ctx.accounts.master_vault;
    let config: &Account<'_, Config> = &ctx.accounts.config; // Get config account
    let clock: Clock = Clock::get()?;

    // Validate fees against global config limits

    require!(
        success_fee_percent <= config.max_success_fee_bps,
        VaultError::MasterFeeExceedsConfig
    );

    require!(
        volume_fee_percent <= config.max_volume_fee_bps,
        VaultError::MasterFeeExceedsConfig
    );
    // Validate take profit bps
    require!(
        take_profit_trigger_bps > 0 && take_profit_trigger_bps <= 10000, // Max 100%
        VaultError::InvalidTakeProfitParameters
    );
    require!(
        take_profit_sell_bps > 0 && take_profit_sell_bps <= 10000, // Max 100%
        VaultError::InvalidTakeProfitParameters
    );

    // Initialize Master Execution Vault State
    master_vault.master_wallet = ctx.accounts.master.key();
    master_vault.total_volume = 0;
    master_vault.total_fees_earned = 0;
    master_vault.total_trades = 0;
    master_vault.nav_lamports = 0;
    master_vault.is_paused = false;
    master_vault.created_at = clock.unix_timestamp;
    master_vault.bump = ctx.bumps.master_vault;
    master_vault.success_fee_percent = success_fee_percent;
    // Default to 51 bps (0.51%) if 0 is provided, or as a protocol standard
    master_vault.volume_fee_percent = if volume_fee_percent == 0 {
        51
    } else {
        volume_fee_percent
    };
    master_vault.position_counter = 0;
    // active_positions is zero-initialized via Default — all slots inactive.
    master_vault.take_profit_trigger_bps = take_profit_trigger_bps;
    master_vault.take_profit_sell_bps = take_profit_sell_bps;
    master_vault.high_water_mark = 0;
    master_vault.active_copier_count = 0;
    master_vault.current_tier = 1; // Start as Community Trader

    // Event Emission - This is what makes events detectable(Critical for indexer)
    emit!(VaultCreatedEvent {
        master_vault: Some(ctx.accounts.master_vault.key()),
        copier_vault: None,
        master_wallet: Some(ctx.accounts.master.key()),
        copier_wallet: None,
        timestamp: clock.unix_timestamp
    });

    msg!(
        "Master Execution Vault Active: {}",
        ctx.accounts.master_vault.key()
    );

    Ok(())
}
