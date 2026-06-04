// smart_contract/programs/zephyr/src/instructions/close_copier_vault.rs
//
// Closes a copier vault and decrements MasterExecutionVault.active_copier_count.
// Execution Architecture: keeps atomic_threshold vs active_copier_count accurate.

use crate::errors::VaultError;
use crate::state::copier_vault::CopierVault;
use crate::state::master_vault::MasterExecutionVault;
use crate::state::position_types::is_all_positions_closed;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct CloseCopierVault<'info> {
    #[account(mut)]
    pub copier: Signer<'info>,

    /// Copier vault to close. Rent is sent to copier. Must have balance 0
    /// and no active positions.
    #[account(
        mut,
        close = copier,
        seeds = [
            b"vault",
            copier.key().as_ref(),
            copier_vault.master_vault.as_ref(),
        ],
        bump = copier_vault.bump,
        constraint = copier_vault.copier == copier.key() @ VaultError::UnauthorizedAccess,
        constraint = copier_vault.balance == 0 @ VaultError::VaultMustBeEmptyToClose,
        constraint = is_all_positions_closed(&copier_vault.active_positions) @ VaultError::VaultMustBeEmptyToClose
    )]
    pub copier_vault: Account<'info, CopierVault>,

    /// Master vault to decrement active_copier_count (must match copier_vault.master_vault)
    #[account(
        mut,
        constraint = copier_vault.master_vault == master_vault.key() @ VaultError::MasterVaultNotFound
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,
}

pub fn handler(ctx: Context<CloseCopierVault>) -> Result<()> {
    let master_vault = &mut ctx.accounts.master_vault;
    master_vault.active_copier_count = master_vault
        .active_copier_count
        .checked_sub(1)
        .ok_or(VaultError::MathOverflow)?;
    msg!(
        "Copier vault closed. Master vault active_copier_count = {}",
        master_vault.active_copier_count
    );
    Ok(())
}
