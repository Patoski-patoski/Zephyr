// smart_contract/programs/zephyr/src/instructions/deposit.rs

use anchor_lang::prelude::*;
use anchor_lang::system_program;
use crate::state::copier_vault::CopierVault;
use crate::errors::VaultError;
use crate::utils::risk_checks::RiskChecker;

/// Deposit SOL into a copier vault
#[derive(Accounts)]
pub struct Deposit<'info> {
    /// The copier who owns the vault (must sign)
    #[account(mut)]
    pub copier: Signer<'info>,
    
    /// The vault account to deposit into
    #[account(
        mut,
        seeds = [
            b"vault",
            copier.key().as_ref(),
            vault.master_vault.as_ref(),
        ],
        bump = vault.bump,
        constraint = vault.copier == copier.key() @ VaultError::UnauthorizedAccess
    )]
    pub vault: Account<'info, CopierVault>,
    
    /// System program for SOL transfers
    pub system_program: Program<'info, System>,
}

/// Handler for deposit instruction
pub fn handler(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    require_gt!(amount, 0, VaultError::InvalidAmount);
    
    let vault: &mut Account<'_, CopierVault> = &mut ctx.accounts.vault;
    let copier: &Signer<'_> = &ctx.accounts.copier;
    
    // Transfer SOL from copier to vault PDA
    let transfer_ix: system_program::Transfer<'_> = system_program::Transfer {
        from: copier.to_account_info(),
        to: vault.to_account_info(),
    };
    
    let cpi_ctx: CpiContext<'_, '_, '_, '_, system_program::Transfer<'_>> = CpiContext::new(
        ctx.accounts.system_program.to_account_info(),
        transfer_ix,
    );
    
    system_program::transfer(cpi_ctx, amount)?;
    
    // Update vault state
    vault.balance = vault.balance
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;
    
    vault.total_deposited = vault.total_deposited
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;
    
    // Update peak balance for high-water mark
    RiskChecker::update_peak_balance(vault);
    
    msg!(
        "Deposited {} lamports to vault. New balance: {}",
        amount,
        vault.balance
    );
    
    Ok(())
}