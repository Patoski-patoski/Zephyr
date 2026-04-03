// smart_contract/programs/zephyr/src/instructions/set_verified_flags.rs
//
// M3: Admin-only instruction. Sets or clears the `verified_flags` bitmask on
// a specific master's MasterExecutionVault, attesting to off-chain criteria
// that cannot be verified on-chain:
//
//   Bit 0 — IDENTITY_VERIFIED        (KYC / legal entity)
//   Bit 1 — RISK_ADJ_RETURN_POSITIVE (Sharpe/Calmar positive)
//   Bit 2 — COPIER_PNL_NET_POSITIVE  (monthly copier PnL net positive)
//   Bit 3 — GOVERNANCE_APPROVED      (full manual governance review)
//
// Takes `new_flags: u8` — the complete new bitmask. The admin can set or
// clear any combination in a single call. Emits an event so the backend
// indexer records every flag change for the audit trail.

use crate::errors::VaultError;
use crate::state::master_vault::MasterExecutionVault;
use crate::state::tier_config::TierConfig;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct SetVerifiedFlags<'info> {
    /// Must be TierConfig.admin.
    #[account(
        constraint = tier_config.admin == admin.key() @ VaultError::UnauthorizedAccess
    )]
    pub admin: Signer<'info>,

    #[account(
        seeds = [TierConfig::SEED],
        bump = tier_config.bump,
    )]
    pub tier_config: Account<'info, TierConfig>,

    /// The MasterExecutionVault whose flags are being updated.
    #[account(
        mut,
        seeds = [
            b"master_vault",
            master_vault.master_wallet.as_ref(),
        ],
        bump = master_vault.bump,
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,
}

#[event]
pub struct VerifiedFlagsChangedEvent {
    pub master_vault: Pubkey,
    pub master_wallet: Pubkey,
    pub old_flags: u8,
    pub new_flags: u8,
    pub admin: Pubkey,
    pub timestamp: i64,
}

pub fn handler(ctx: Context<SetVerifiedFlags>, new_flags: u8) -> Result<()> {
    let vault = &mut ctx.accounts.master_vault;
    let clock = Clock::get()?;

    let old_flags = vault.verified_flags;
    vault.verified_flags = new_flags;

    emit!(VerifiedFlagsChangedEvent {
        master_vault: vault.key(),
        master_wallet: vault.master_wallet,
        old_flags,
        new_flags,
        admin: ctx.accounts.admin.key(),
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "verified_flags updated for master {}: {:#010b} → {:#010b}",
        vault.master_wallet,
        old_flags,
        new_flags,
    );

    Ok(())
}
