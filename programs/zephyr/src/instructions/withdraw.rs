// smart_contract/programs/zephyr/src/instructions/withdraw.rs

use crate::errors::VaultError;
use crate::instructions::WithdrawalEvent;
use crate::state::copier_vault::CopierVault;
use anchor_lang::prelude::*;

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
            vault.master_vault.as_ref(),
        ],
        bump = vault.bump,
        constraint = vault.copier == copier.key() @ VaultError::UnauthorizedAccess
    )]
    pub vault: Account<'info, CopierVault>,

    /// System program (required for account validation)
    pub system_program: Program<'info, System>,
}

/// Handler for withdraw instruction
pub fn handler(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
    require_gt!(amount, 0, VaultError::InvalidTradeAmount);

    let vault: &mut Account<'_, CopierVault> = &mut ctx.accounts.vault;
    let copier: &Signer<'_> = &ctx.accounts.copier;

    // Check sufficient balance
    require_gte!(vault.balance, amount, VaultError::InsufficientBalance);

    // Calculate rent-exempt minimum (we need to keep this in the vault PDA)
    let rent: Rent = Rent::get()?;
    let min_balance = rent.minimum_balance(8 + CopierVault::INIT_SPACE);

    // Ensure we don't withdraw below rent-exempt minimum
    let available_balance: u64 = vault
        .to_account_info()
        .lamports()
        .checked_sub(min_balance)
        .ok_or(VaultError::InsufficientBalance)?;

    require_gte!(available_balance, amount, VaultError::InsufficientBalance);

    let clock: Clock = Clock::get()?;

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
    vault.balance = vault
        .balance
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;

    // Emit withdrawal event
    emit!(WithdrawalEvent {
        vault: vault.key(),
        withdrawer: copier.key(),
        amount,
        new_balance: vault.balance,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Withdrew {} lamports from vault. Remaining balance: {}",
        amount,
        vault.balance
    );

    Ok(())
}
