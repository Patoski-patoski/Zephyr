// smart_contract/programs/zephyr/src/instructions/pause_copying.rs
//
// Week 7: Pause / resume a copier vault.
//
// Pause: copier (or admin) halts new copy executions.
// Resume: copier re-enables copy execution after a pause.
//
// Both are copier-owned operations — only the vault owner can pause/resume
// their own vault (admin can force-pause via emergency_withdraw instead).

use crate::errors::VaultError;
use crate::state::copier_vault::CopierVault;
use anchor_lang::prelude::*;

// Accounts -----------------------------------

#[derive(Accounts)]
pub struct PauseCopying<'info> {
    /// The copier who owns this vault.
    pub copier: Signer<'info>,

    /// The copier vault to pause or resume.
    #[account(
        mut,
        seeds = [
            b"vault",
            copier_vault.copier.as_ref(),
            copier_vault.master_vault.as_ref(),
        ],
        bump = copier_vault.bump,
        constraint = copier_vault.copier == copier.key() @ VaultError::UnauthorizedAccess,
    )]
    pub copier_vault: Account<'info, CopierVault>,
}

// -- Events ---------------------------------

#[event]
pub struct VaultPausedEvent {
    pub copier_vault: Pubkey,
    pub copier: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct VaultResumedEvent {
    pub copier_vault: Pubkey,
    pub copier: Pubkey,
    pub timestamp: i64,
}

// -- Handlers -----------------------------------

pub fn pause_handler(ctx: Context<PauseCopying>) -> Result<()> {
    let vault: &mut Account<'_, CopierVault> = &mut ctx.accounts.copier_vault;
    let clock: Clock = Clock::get()?;

    require!(!vault.is_paused, VaultError::CopierVaultPaused);

    vault.is_paused = true;

    emit!(VaultPausedEvent {
        copier_vault: vault.key(),
        copier: vault.copier,
        timestamp: clock.unix_timestamp,
    });

    msg!("⏸️  Vault paused: {}", vault.key());
    Ok(())
}

pub fn resume_handler(ctx: Context<PauseCopying>) -> Result<()> {
    let vault: &mut Account<'_, CopierVault> = &mut ctx.accounts.copier_vault;
    let clock: Clock = Clock::get()?;

    require!(vault.is_paused, VaultError::CopierVaultNotPaused); // must be paused to resume

    vault.is_paused = false;

    emit!(VaultResumedEvent {
        copier_vault: vault.key(),
        copier: vault.copier,
        timestamp: clock.unix_timestamp,
    });

    msg!("▶️  Vault resumed: {}", vault.key());
    Ok(())
}
