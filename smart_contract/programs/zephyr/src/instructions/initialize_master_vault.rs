// smart_contract/programs/zephyr/src/instructions/initialize_master_vault.rs

use anchor_lang::prelude::*;
use crate::state::master_vault::{ MasterExecutionVault };
use crate::errors::VaultError;

/// Initialize a Master Execution Vault for a master trader
/// THis vault enforces all copy trading rules and fee collection
#[derive(Accounts)]
pub struct InitializeMasterVault<'info> {
    /// The master trader creating their execution vault
    #[account(mut)]
    pub master: Signer<'info>,

    /// The aster Execution Vault PDA to create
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
    // validate fee configuration
    require!(
        fee_config.success_fee_percent <= MasterExecutionVault::MAX_SUCCESS_FEE,
        VaultError::InvalidFeeConfig
    );
    require!(
        fee_config.volume_fee_percent <= MasterExecutionVault::MAX_VOLUME_FEE,
        VaultError::InvalidFeeConfig
    );

    let master_vault: &mut Account<'_, MasterExecutionVault> = &mut ctx.accounts.master_vault;

    // Initialize Master Execution Vault
    master_vault.master_wallet = ctx.accounts.master.key();
    master_vault.success_fe_percent = fee_config.success_fee_percent;
    master_vault.volume_fee_percent = fee_config.volume_fee_percent;
    master_vault.total_volume = 0;
    master_vault.total_fees_earned = 0;
    master_vault.total_trades = 0;
    master_vault.is_paused = false;
    master_vault.bump = ctx.bumps.master_vault;

    msg!(
        "Master Execution Vault initialized for master: {}",
        master_vault.master_wallet
    );
    msg!(
        "Success fee: {}bps, volume fee: {}bps",
        master_vault.success_fe_percent,
        master_vault.volume_fee_percent
    );

    Ok(())

}