// smart_contract/programs/zephyr/src/instructions/accept_authority.rs
//
// M4: The proposed new authority accepts the transfer after the timelock expires.
//
// Only the pending_authority key can call this instruction.
// Only callable once authority_change_after has passed.
// Clears the pending state after acceptance.

use crate::errors::VaultError;
use crate::state::governance_config::GovernanceConfig;
use anchor_lang::prelude::*;

// Accounts

#[derive(Accounts)]
pub struct AcceptAuthority<'info> {
    /// Must be governance_config.pending_authority.
    #[account(
        constraint = governance_config.pending_authority == authority.key() @ VaultError::UnauthorizedAccess
    )]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [GovernanceConfig::SEED],
        bump = governance_config.bump,
    )]
    pub governance_config: Account<'info, GovernanceConfig>,
}

// Events
#[event]
pub struct AuthorityTransferCompleted {
    pub old_authority: Pubkey,
    pub new_authority: Pubkey,
    pub timestamp: i64,
}

// Handler

pub fn handler(ctx: Context<AcceptAuthority>) -> Result<()> {
    let gc = &mut ctx.accounts.governance_config;
    let clock = Clock::get()?;

    // Guard: timelock must have elapsed
    require_gte!(
        clock.unix_timestamp,
        gc.authority_change_after,
        VaultError::TimelockNotExpired
    );

    let old_authority = gc.primary_authority;
    let new_authority = gc.pending_authority;

    // Apply the transfer
    gc.primary_authority = new_authority;
    gc.pending_authority = Pubkey::default();
    gc.authority_change_after = 0;
    gc.updated_at = clock.unix_timestamp;

    emit!(AuthorityTransferCompleted {
        old_authority,
        new_authority,
        timestamp: clock.unix_timestamp,
    });

    msg!("✅ Authority transfer completed.");
    msg!("  Old authority: {}", old_authority);
    msg!("  New authority: {}", new_authority);
 
    Ok(())

}