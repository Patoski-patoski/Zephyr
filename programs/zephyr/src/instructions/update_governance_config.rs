// zephyr_program/programs/zephyr/src/instructions/update_governance_config.rs
//
// M4: Primary-authority-only update for non-authority fields in GovernanceConfig.
//
// Does NOT cover:
//   - Changing primary_authority  → use transfer_authority + accept_authority
//   - Toggling emergency pause    → use emergency_pause_protocol
//
// Covers:
//   - emergency_admin
//   - timelock_seconds
//   - upgrade_authority  (informational record)
//   - min_proposal_threshold  (future DAO)

use crate::errors::VaultError;
use crate::state::governance_config::GovernanceConfig;
use anchor_lang::prelude::*;

// Accounts

#[derive(Accounts)]
pub struct UpdateGovernanceConfig<'info> {
    #[account(
        constraint = governance_config.primary_authority == authority.key() @ VaultError::UnauthorizedAccess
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
pub struct GovernanceConfigUpdated {
    pub updated_by: Pubkey,
    pub timestamp: i64,
}

// Handler

pub fn handler(
    ctx: Context<UpdateGovernanceConfig>,
    new_emergency_admin: Option<Pubkey>,
    new_timelock_seconds: Option<i64>,
    new_upgrade_authority: Option<Pubkey>,
    new_min_proposal_threshold: Option<u64>,
) -> Result<()> {
    let gc = &mut ctx.accounts.governance_config;
    let clock = Clock::get()?;

    if let Some(v) = new_emergency_admin {
        require_neq!(v, Pubkey::default(), VaultError::InvalidGovernanceParams);
        gc.emergency_admin = v;
        msg!("  Emergency admin → {}", v);
    }
    if let Some(v) = new_timelock_seconds {
        require_gte!(v, 0, VaultError::InvalidGovernanceParams);
        gc.timelock_seconds = v;
        msg!("  Timelock → {}", v);
    }
    if let Some(v) = new_upgrade_authority {
        gc.upgrade_authority = v;
        msg!("  Upgrade authority → {}", v);
    }
    if let Some(v) = new_min_proposal_threshold {
        gc.min_proposal_threshold = v;
        msg!("  Min proposal threshold → {}", v);
    }

    gc.updated_at = clock.unix_timestamp;

    emit!(GovernanceConfigUpdated {
        updated_by: ctx.accounts.authority.key(),
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "✅ GovernanceConfig updated by {}",
        ctx.accounts.authority.key()
    );
    Ok(())
}
