// smart_contract/programs/zephyr/src/instructions/toggle_master_pause.rs

use crate::errors::VaultError;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct MasterStatusUpdate<'info> {
    pub master: Signer<'info>,
    #[account(
        mut,
        seeds = [b"master_vault", master.key().as_ref()],
        bump = master_vault.bump,
        constraint = master_vault.master_wallet == master.key() @ VaultError::UnauthorizedMaster
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,
}

#[event]
pub struct MasterVaultStatusEvent {
    pub master_vault: Pubkey,
    pub action_by: Pubkey,
    pub is_paused: bool,
    pub timestamp: i64,
}

pub fn pause_handler(ctx: Context<MasterStatusUpdate>) -> Result<()> {
    let vault = &mut ctx.accounts.master_vault;
    require!(!vault.is_paused, VaultError::VaultAlreadyPaused);

    vault.is_paused = true;

    emit!(MasterVaultStatusEvent {
        master_vault: vault.key(),
        action_by: ctx.accounts.master.key(),
        is_paused: true,
        timestamp: Clock::get()?.unix_timestamp,
    });

    Ok(())
}

pub fn resume_handler(ctx: Context<MasterStatusUpdate>) -> Result<()> {
    let vault = &mut ctx.accounts.master_vault;
    require!(vault.is_paused, VaultError::VaultNotPaused);

    vault.is_paused = false;

    emit!(MasterVaultStatusEvent {
        master_vault: vault.key(),
        action_by: ctx.accounts.master.key(),
        is_paused: false,
        timestamp: Clock::get()?.unix_timestamp,
    });

    Ok(())
}
