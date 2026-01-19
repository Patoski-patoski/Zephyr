use anchor_lang::prelude::*;
use crate::state::*;
use crate::errors::VaultError;

/// Withdraw SOL from a vault
#[derive(Accounts)]
pub struct Withdraw<'info> {
    /// The copier who owns the vault (must sign)
    #[account(mut)]
    pub copier: Signer<'info>,
    
    /// The vault account to withdraw from
    #[account(
        mut,
        seeds = [
            b"vault",
            copier.key().as_ref(),
            vault.master.as_ref(),
        ],
        bump = vault.bump,
        constraint = vault.copier == copier.key() @ VaultError::UnauthorizedAccess
    )]
    pub vault: Account<'info, Vault>,
    
    /// System program (required for account validation)
    pub system_program: Program<'info, System>,
}

/// Handler for withdraw instruction
pub fn handler(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
    require!(amount > 0, VaultError::InvalidAmount);
    
    let vault: &mut Account<'_, Vault> = &mut ctx.accounts.vault;
    let copier: &Signer<'_> = &ctx.accounts.copier;
    
    // Check sufficient balance
    require!(
        vault.balance >= amount,
        VaultError::InsufficientBalance
    );
    
    // Calculate rent-exempt minimum (we need to keep this in the vault PDA)
    let rent = Rent::get()?;
    let min_balance = rent.minimum_balance(Vault::LEN);
    
    // Ensure we don't withdraw below rent-exempt minimum
    let available_balance: u64 = vault
        .to_account_info()
        .lamports()
        .checked_sub(min_balance)
        .ok_or(VaultError::InsufficientBalance)?;
    
    require!(
        amount <= available_balance,
        VaultError::InsufficientBalance
    );
    
    // Transfer SOL from vault PDA to copier
    **vault.to_account_info().try_borrow_mut_lamports()? = vault
        .to_account_info()
        .lamports()
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;
    
    **copier.to_account_info().try_borrow_mut_lamports()? = copier
        .to_account_info()
        .lamports()
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;
    
    // Update vault state
    vault.balance = vault.balance
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;
    
    msg!(
        "Withdrew {} lamports from vault. Remaining balance: {}",
        amount,
        vault.balance
    );
    
    Ok(())
}