//  smart_contract/programs/zephyr/src/instructions/transfer_authority.rs
//
// M4: Initiates a timelocked authority transfer.
//
// Flow:
//   1. primary_authority calls transfer_authority(new_authority)
//      → pending_authority = new_authority
//      → authority_change_after = now + timelock_seconds
//
//   2. [timelock_seconds must elapse]
//
//   3. new_authority calls accept_authority()
//      → primary_authority = pending_authority
//      → pending clears
//
// The current authority can cancel at any time before acceptance.
//
// Safety guarantees:
//   - Cannot propose Pubkey::default() as new authority (nullifies control)
//   - Cannot propose the current authority (no-op loop)
//   - Overwrites any existing pending transfer (intentional — allows correction)

use crate::errors::VaultError;
use crate::state::governance_config::GovernanceConfig;
use anchor_lang::prelude::*;

// Accounts

#[derive(Accounts)]
pub struct TransferAuthority<'info> {
    #[account(
        constraint = governance_config.primary_authority == authority.key() @ VaultError::UnauthorizedAccess
    )]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds =[GovernanceConfig::SEED],
        bump = governance_config.bump,
    )]
    pub governance_config: Account<'info, GovernanceConfig>,
}

// Events

#[event]
pub struct AuthorityTransferInitiated {
    pub from_authority: Pubkey,
    pub to_authority: Pubkey,
    /// Unix timestamp after which accept_authority must be called
    pub effective_after: i64,
    pub timelock_seconds: i64,
    pub timestamp: i64,
}

pub fn handler(ctx: Context<TransferAuthority>, new_authority: Pubkey) -> Result<()> {
    let gc = &mut ctx.accounts.governance_config;
    let clock = Clock::get()?;

    require_neq!(
        new_authority,
        Pubkey::default(),
        VaultError::InvalidGovernanceParams
    );
    require_neq!(
        new_authority,
        gc.primary_authority,
        VaultError::InvalidGovernanceParams
    );

    let effective_after = clock.unix_timestamp.saturating_add(gc.timelock_seconds);

    gc.pending_authority = new_authority;
    gc.authority_change_after = effective_after;
    gc.updated_at = clock.unix_timestamp;

    emit!(AuthorityTransferInitiated {
        from_authority: gc.primary_authority,
        to_authority: gc.pending_authority,
        effective_after,
        timelock_seconds: gc.timelock_seconds,
        timestamp: clock.unix_timestamp,
    });
    msg!("⏳ Authority transfer initiated.");
    msg!("  From           : {}", gc.primary_authority);
    msg!("  To (pending)   : {}", new_authority);
    msg!(
        "  Effective after: {} (in {}s)",
        effective_after,
        gc.timelock_seconds
    );

    Ok(())
}
