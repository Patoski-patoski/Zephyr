// smart_contract/programs/zephyr/src/instructions/initialize_governance_config.rs
//
// M4: One-time initialization of the GovernanceConfig PDA.
//
// MUST be the first instruction called on any fresh Zephyr deployment.
// The payer becomes primary_authority; a separate emergency_admin key
// is provided so that emergency powers are isolated from day-to-day ops.

use crate::errors::VaultError;
use crate::state::governance_config::GovernanceConfig;
use anchor_lang::prelude::*;

// Accounts

#[derive(Accounts)]
pub struct InitializeGovernanceConfig<'info> {
    /// Deployer / founder wallet - becomes primary authority.
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + GovernanceConfig::INIT_SPACE,
        seeds =[GovernanceConfig::SEED],
        bump,
    )]
    pub governance_config: Account<'info, GovernanceConfig>,

    pub system_program: Program<'info, System>,
}

// Events

#[event]
pub struct GovernanceConfigInitialized {
    pub primary_authority: Pubkey,
    pub emergency_admin: Pubkey,
    pub timelock_seconds: i64,
    pub upgrade_authority: Pubkey,
    pub timestamp: i64,
}

// - Handler

pub fn handler(
    ctx: Context<InitializeGovernanceConfig>,
    // Key that nay only toggle emergency_pause_enabled.
    emergency_admin: Pubkey,
    // Minimum seconds between transfer_authority and accept_authority.
    // Set to 0 for devnet; to use >= 172_800 (42 hours) for mainnet
    timelock_seconds: i64,
    // The BPF program upgrade authority (for transparency).
    upgrade_authority: Pubkey,
) -> Result<()> {
    require_gte!(timelock_seconds, 0, VaultError::InvalidGovernanceParams);
    require_neq!(
        emergency_admin,
        Pubkey::default(),
        VaultError::InvalidGovernanceParams
    );

    let gc = &mut ctx.accounts.governance_config;
    let clock: Clock = Clock::get()?;

    gc.primary_authority = ctx.accounts.authority.key();
    gc.emergency_admin = emergency_admin;
    gc.emergency_pause_enabled = false;
    gc.timelock_seconds = timelock_seconds;
    gc.pending_authority = Pubkey::default();
    gc.authority_change_after = 0;
    gc.upgrade_authority = upgrade_authority;
    gc.min_proposal_threshold = 0;
    gc.updated_at = clock.unix_timestamp;
    gc.bump = ctx.bumps.governance_config;

    emit!(GovernanceConfigInitialized {
        primary_authority: gc.primary_authority,
        emergency_admin: gc.emergency_admin,
        timelock_seconds: gc.timelock_seconds,
        upgrade_authority: gc.upgrade_authority,
        timestamp: clock.unix_timestamp,
    });

    msg!("✅ GovernanceConfig initialized.");
    msg!("  Primary authority : {}", gc.primary_authority);
    msg!("  Emergency admin   : {}", gc.emergency_admin);
    msg!("  Timelock          : {}s", gc.timelock_seconds);
    msg!("  Upgrade authority : {}", gc.upgrade_authority);

    Ok(())
}
