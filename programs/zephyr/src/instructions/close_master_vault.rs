// zephyr_program/programs/zephyr/src/instructions/close_master_vault.rs

use crate::errors::VaultError;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;

/// Close a Master Execution Vault and reclaim all SOL (rent + remaining balance)
#[derive(Accounts)]
pub struct CloseMasterVault<'info> {
    /// The master trader who owns the vault
    #[account(mut)]
    pub master: Signer<'info>,

    /// The Master Execution Vault PDA to close
    #[account(
        mut,
        close = master, // Sends all lamports in the account to the 'master' signer
        seeds = [
            b"master_vault",
            master.key().as_ref(),
        ],
        bump = master_vault.bump,
        constraint = master_vault.master_wallet == master.key() @ VaultError::UnauthorizedMaster,
        // Optional safety check: Ensure no active copiers remain
        constraint = master_vault.active_copier_count == 0 @ VaultError::InvalidVaultState,
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

    pub system_program: Program<'info, System>,
}

pub fn handler(_ctx: Context<CloseMasterVault>) -> Result<()> {
    msg!("Master Execution Vault closed successfully. SOL reclaimed.");
    Ok(())
}
