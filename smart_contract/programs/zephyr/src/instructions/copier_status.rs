// smart_contract/programs/zephyr/src/instructions/copier_status.rs

use crate::errors::VaultError;
use crate::state::copier_vault::CopierVault;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct CopierStatusUpdate<'info> {
    pub copier: Signer<'info>,
    #[account(
        mut,
        seeds = [b"vault", copier.key().as_ref(), copier_vault.master_vault.as_ref()],
        bump = copier_vault.bump,
        constraint = copier_vault.copier == copier.key() @ VaultError::UnauthorizedAccess
    )]
    pub copier_vault: Account<'info, CopierVault>,
}

#[event]
pub struct CopierVaultStatusEvent {
    pub copier_vault: Pubkey,
    pub action_by: Pubkey, // Unified name for the signer
    pub is_paused: bool,   // True if paused, False if resumed
    pub timestamp: i64,
}

pub fn pause_handler(ctx: Context<CopierStatusUpdate>) -> Result<()> {
    let vault = &mut ctx.accounts.copier_vault;
    require!(!vault.is_paused, VaultError::VaultAlreadyPaused);

    vault.is_paused = true;

    emit!(CopierVaultStatusEvent {
        copier_vault: vault.key(),
        action_by: ctx.accounts.copier.key(), // The Signer
        is_paused: true,
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!(
        "Vault {} paused by {}",
        vault.key(),
        ctx.accounts.copier.key()
    );
    Ok(())
}

pub fn resume_handler(ctx: Context<CopierStatusUpdate>) -> Result<()> {
    let vault = &mut ctx.accounts.copier_vault;
    require!(vault.is_paused, VaultError::VaultNotPaused);

    vault.is_paused = false;

    emit!(CopierVaultStatusEvent {
        copier_vault: vault.key(),
        action_by: ctx.accounts.copier.key(),
        is_paused: false, // Explicitly false for 'Resumed'
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!(
        "Copier Vault {} resumed by {}",
        vault.key(),
        ctx.accounts.copier.key()
    );
    Ok(())
}
