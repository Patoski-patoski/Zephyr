// smart_contract/programs/zephyr/src/instructions/initialize_copier_vault.rs

// Now links copier vault to Master execution Vault PDA

use anchor_lang::prelude::*;
use crate::state::{
    copier_vault::{CopierVault, RiskParams, VaultStats},
    master_vault::MasterExecutionVault
};
use crate::errors::VaultError;

/// Initialize a new copier vault linked to a Master Execution Vault
#[derive(Accounts)]
#[instruction(bump: u8)]
pub struct InitializeCopierVault<'info> {
    /// The copier creating the vault
    #[account(mut)]
    pub copier: Signer<'info>,

    /// CHECK: The master_wallet is used to derive the master_vault PDA, which is then validated.
    pub master_wallet: UncheckedAccount<'info>,
    
    /// The Master Execution Vault to copy from
    /// CRITICAL: We link to the vault PDA, NOT the master wallet
    #[account(
        // Verifies that this the correct PDA for the provided master_wallet
        seeds = [
            b"master_vault",
            master_wallet.key().as_ref(),
        ],
        bump = master_vault.bump,
        // Ensure the vault isn't paused before allowing new copiers
        constraint = !master_vault.is_paused @ VaultError::MasterVaultPaused
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,
    
    /// The copier vault PDA account to create
    /// Derived from: ["copier_vault", master_vault]
    #[account(
        init,
        payer = copier,
        space = 8 + CopierVault::INIT_SPACE,
        seeds = [
            b"vault",
            copier.key().as_ref(),
            master_vault.key().as_ref(), // links to master vault PDA
        ],
        bump
    )]
    pub copier_vault: Account<'info, CopierVault>,
    
    pub system_program: Program<'info, System>,
}

/// Handler for initialize_vault instruction
pub fn handler(
    ctx: Context<InitializeCopierVault>,
    risk_params: RiskParams,
) -> Result<()> {
    // Validate risk parameters
    require!(
        risk_params.max_loss_pct > 0 && risk_params.max_loss_pct <= 100,
        VaultError::InvalidRiskParams
    );
    require!(
        risk_params.max_trade_size_pct > 0 && risk_params.max_trade_size_pct <= 100,
        VaultError::InvalidRiskParams
    );
    require!(
        risk_params.max_drawdown_pct > 0 && risk_params.max_drawdown_pct <= 100,
        VaultError::InvalidRiskParams
    );
    
    // Initialize copier vault
    let copier_vault: &mut Account<'_, CopierVault> = &mut ctx.accounts.copier_vault;
    copier_vault.copier = ctx.accounts.copier.key();
    copier_vault.master_vault = ctx.accounts.master_vault.key(); // links to master vault PDA
    copier_vault.balance = 0;
    copier_vault.total_deposited = 0;
    copier_vault.risk_params = risk_params;
    copier_vault.stats = VaultStats::default();
    copier_vault.is_paused = false;
    copier_vault.bump = ctx.bumps.copier_vault;
    
    msg!("Vault initialized: copier={}, master_vault={}", 
         copier_vault.copier,
         copier_vault.master_vault
    );
    
    Ok(())
}