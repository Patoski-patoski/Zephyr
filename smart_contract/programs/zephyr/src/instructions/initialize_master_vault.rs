// smart_contract/programs/zephyr/src/instructions/initialize_master_vault.rs

use anchor_lang::prelude::*;
use crate::state::master_vault::{
    MasterExecutionVault,
    VaultCreatedEvent
};
use crate::errors::VaultError;
use crate::state::Config;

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
        seeds = [Config::SEED],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,

    pub system_program: Program<'info, System>
}

/// Fee configuration for the master vault
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy)]
pub struct FeeConfig {
    pub success_fee_percent: u16,  // Basis points (e.g., 2000 = 20%)
    pub volume_fee_percent: u16,   // Basis points (e.g., 50 = 0.5%)
}


/// Handler for initialize_master_vault instruction
pub fn handler(
    ctx: Context<InitializeMasterVault>,
    fee_config: FeeConfig,
) -> Result<()> {
    // Hardcoded Invariant Checks to validate fee configuration
    require!(
        fee_config.success_fee_percent <= ctx.accounts.config.max_success_fee,
        VaultError::InvalidFeeConfig
    );
    require!(
        fee_config.volume_fee_percent <= ctx.accounts.config.max_volume_fee,
        VaultError::InvalidFeeConfig
    );

    let master_vault: &mut Account<'_, MasterExecutionVault>= &mut ctx.accounts.master_vault;
    let clock: Clock = Clock::get()?;

    // Initialize Master Execution Vault State
    master_vault.master_wallet = ctx.accounts.master.key();
    master_vault.success_fee_percent = fee_config.success_fee_percent;
    master_vault.volume_fee_percent = fee_config.volume_fee_percent;
    master_vault.total_volume = 0;
    master_vault.total_fees_earned = 0;
    master_vault.total_trades = 0;
    master_vault.total_deposits = 0;
    master_vault.is_paused = false;
    master_vault.created_at = clock.unix_timestamp;
    master_vault.bump = ctx.bumps.master_vault;

    // Event Emission - This is what makes events detectable(Critical for indexer)
    emit!(VaultCreatedEvent {
        master_vault: Some(ctx.accounts.master_vault.key()),
        copier_vault: None,
        master_wallet: Some(ctx.accounts.master.key()),
        copier_wallet: None,
        timestamp: clock.unix_timestamp
    });

    msg!("Master Execution Vault Active: {}", ctx.accounts.master_vault.key());

    Ok(())

}