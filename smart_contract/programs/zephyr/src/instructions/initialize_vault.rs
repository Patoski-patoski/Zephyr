// smart_contract/programs/zephyr/src/instructions/initialize_vault

use anchor_lang::prelude::*;
use crate::state::*;
use crate::errors::VaultError;

/// Initialize a new vault for copy trading
#[derive(Accounts)]
#[instruction(bump: u8)]
pub struct InitializeVault<'info> {
    /// The copier creating the vault
    #[account(mut)]
    pub copier: Signer<'info>,
    
    /// The master trader to copy (doesn't need to sign)
    /// CHECK: This is safe because we're just storing the address
    pub master: AccountInfo<'info>,
    
    /// The vault PDA account to create
    #[account(
        init,
        payer = copier,
        space = Vault::LEN,
        seeds = [
            b"vault",
            copier.key().as_ref(),
            master.key().as_ref(),
        ],
        bump
    )]
    pub vault: Account<'info, Vault>,
    
    pub system_program: Program<'info, System>,
}

/// Handler for initialize_vault instruction
pub fn handler(
    ctx: Context<InitializeVault>,
    // bump: u8,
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
    
    // Initialize vault
    let vault: &mut Account<'_, Vault> = &mut ctx.accounts.vault;
    vault.copier = ctx.accounts.copier.key();
    vault.master = ctx.accounts.master.key();
    vault.balance = 0;
    vault.total_deposited = 0;
    vault.risk_params = risk_params;
    vault.stats = VaultStats::default();
    vault.is_paused = false;
    vault.bump = ctx.bumps.vault;
    
    msg!("Vault initialized: copier={}, master={}", 
         vault.copier, vault.master);
    
    Ok(())
}