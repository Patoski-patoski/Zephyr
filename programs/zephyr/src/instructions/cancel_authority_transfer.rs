// smart_contract/programs/zephyr/src/instructions/cancel_authority_transfer.rs
//
// M4: The CURRENT primary_authority cancels a pending transfer.
//
// Useful when a transfer was initiated with the wrong key or when the
// authority wants to abort a handoff before the new key accepts it.
// Can be called at any point before accept_authority is invoked.

use crate::errors::VaultError;
use crate::state::governance_config::GovernanceConfig;
use anchor_lang::prelude::*;

// Accounts

#[derive(Accounts)]
pub struct CancelAuthorityTransfer<'info> {
    /// Must be the current primary_authority (Not the pending authority)
    #[account(
        constraint = governance_config.primary_authority == authority.key()
        @ VaultError::UnauthorizedAccess
    )]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [GovernanceConfig::SEED],
        bump = governance_config.bump
    )]
    pub governance_config: Account<'info, GovernanceConfig>,
}

// Events

#[event]
pub struct AuthorityTransferCancelled {
    pub cancelled_pending_authority: Pubkey,
    pub cancelled_by: Pubkey,
    pub timestamp: i64,
}

// Handler

pub fn handler(ctx: Context<CancelAuthorityTransfer>) -> Result<()> {
    let gc = &mut ctx.accounts.governance_config;
    let clock = Clock::get()?;

    require!(
        gc.has_pending_transfer(),
        VaultError::NoPendingAuthorityTransfer
    );

    let cancelled = gc.pending_authority;

    gc.pending_authority = Pubkey::default();
    gc.authority_change_after = 0;
    gc.updated_at = clock.unix_timestamp;

    emit!(AuthorityTransferCancelled {
        cancelled_pending_authority: cancelled,
        cancelled_by: ctx.accounts.authority.key(),
        timestamp: clock.unix_timestamp,
    });

    msg!("🚫 Authority transfer cancelled.");
    msg!("  Cancelled pending authority: {}", cancelled);
    msg!(
        "  Cancelled by              : {}",
        ctx.accounts.authority.key()
    );

    Ok(())
}
