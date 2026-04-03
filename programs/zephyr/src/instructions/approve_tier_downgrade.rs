// smart_contract/programs/zephyr/src/instructions/approve_tier_downgrade.rs
//
// M3: Admin-only instruction. Moves `pending_downgrade_tier` into `current_tier`,
// making the lower revenue split active on the next trade.
//
// Flow:
//   1. call_trade.rs detects tier drop → sets pending_downgrade_tier = lower_tier
//   2. current_tier stays unchanged → master still earns their current (higher) split
//   3. Admin reviews off-chain (confirms drawdown is genuine, not a data anomaly)
//   4. Admin calls approve_tier_downgrade
//   5. current_tier = pending_downgrade_tier, pending_downgrade_tier = 0
//   6. Next trade uses the new lower split
//
// reject = true clears pending_downgrade_tier without applying it.

use crate::errors::VaultError;
use crate::state::master_vault::MasterExecutionVault;
use crate::state::tier_config::TierConfig;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct ApproveTierDowngrade<'info> {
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
pub struct TierDowngradeApprovedEvent {
    pub master_vault: Pubkey,
    pub master_wallet: Pubkey,
    pub from_tier: u8,
    pub to_tier: u8,
    pub admin: Pubkey,
    pub timestamp: i64,
}

#[event]
pub struct TierDowngradeRejectedEvent {
    pub master_vault: Pubkey,
    pub master_wallet: Pubkey,
    pub kept_tier: u8,
    pub rejected_tier: u8,
    pub admin: Pubkey,
    pub timestamp: i64,
}

/// `reject = true` clears the pending downgrade without applying it.
pub fn handler(ctx: Context<ApproveTierDowngrade>, reject: bool) -> Result<()> {
    let vault = &mut ctx.accounts.master_vault;
    let clock = Clock::get()?;

    require!(
        vault.pending_downgrade_tier != 0,
        VaultError::NoPendingDowngrade
    );

    let from_tier = vault.current_tier;
    let pending_tier = vault.pending_downgrade_tier;

    if reject {
        vault.pending_downgrade_tier = 0;

        emit!(TierDowngradeRejectedEvent {
            master_vault: vault.key(),
            master_wallet: vault.master_wallet,
            kept_tier: from_tier,
            rejected_tier: pending_tier,
            admin: ctx.accounts.admin.key(),
            timestamp: clock.unix_timestamp,
        });

        msg!(
            "Tier downgrade REJECTED for {}: staying at tier {}",
            vault.master_wallet,
            from_tier
        );
    } else {
        vault.current_tier = pending_tier;
        vault.pending_downgrade_tier = 0;
        vault.tier_confirmed_slot = clock.slot;

        emit!(TierDowngradeApprovedEvent {
            master_vault: vault.key(),
            master_wallet: vault.master_wallet,
            from_tier,
            to_tier: pending_tier,
            admin: ctx.accounts.admin.key(),
            timestamp: clock.unix_timestamp,
        });

        msg!(
            "Tier downgrade APPROVED for {}: tier {} → {}",
            vault.master_wallet,
            from_tier,
            pending_tier
        );
    }

    Ok(())
}
