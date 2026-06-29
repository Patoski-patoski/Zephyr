// smart_contract/programs/zephyr/src/instructions/emergency_withdraw.rs
//
// Week 7: Admin-only emergency withdrawal from a copier vault.
//
// Gated behind RiskConfig.emergency_risk_override == true (set by
// emergency_override instruction). Allows the admin to return all
// remaining balance to the copier's wallet in a crisis scenario
// (e.g. oracle manipulation, runaway loss, protocol exploit).
//
// Safety properties:
//   - Requires RiskConfig.emergency_risk_override == true
//   - Requires caller to be RiskConfig.admin
//   - Forces vault to paused state after execution
//   - Emits an auditable event
//   - Does NOT close the account (copier can resume later)

use crate::errors::VaultError;
use crate::state::copier_vault::CopierVault;
use crate::state::position_types::PositionState;
use crate::state::risk_config::RiskConfig;
use anchor_lang::prelude::*;

// ── Accounts ─────────────────────────────────────────────────────────────────

#[derive(Accounts)]
pub struct EmergencyWithdraw<'info> {
    /// Protocol admin (must match RiskConfig.admin)
    #[account(
        mut,
        constraint = risk_config.admin == admin.key() @ VaultError::UnauthorizedAccess
    )]
    pub admin: Signer<'info>,

    /// The copier who owns the vault — receives their balance back.
    /// CHECK: verified via copier_vault.copier constraint below.
    #[account(mut)]
    pub copier: SystemAccount<'info>,

    /// The copier vault to drain.
    #[account(
        mut,
        seeds = [
            b"vault",
            copier_vault.copier.as_ref(),
            copier_vault.master_vault.as_ref(),
        ],
        bump = copier_vault.bump,
        constraint = copier_vault.copier == copier.key() @ VaultError::UnauthorizedAccess,
    )]
    pub copier_vault: Account<'info, CopierVault>,

    /// Protocol risk config — must have emergency_risk_override == true
    #[account(
        seeds = [RiskConfig::SEED],
        bump = risk_config.bump,
        constraint = risk_config.emergency_risk_override @ VaultError::UnauthorizedAccess,
    )]
    pub risk_config: Account<'info, RiskConfig>,

    pub system_program: Program<'info, System>,
}

// ── Events ────────────────────────────────────────────────────────────────────

#[event]
pub struct EmergencyWithdrawEvent {
    pub copier_vault: Pubkey,
    pub copier: Pubkey,
    pub admin: Pubkey,
    /// Amount of lamports returned to copier
    pub amount_withdrawn: u64,
    /// Whether an open position existed at time of withdrawal
    pub had_open_position: bool,
    pub timestamp: i64,
}

// ── Handler ───────────────────────────────────────────────────────────────────

/// Handler for emergency_withdraw.
///
/// Flow:
/// 1.  Verify emergency_risk_override is active (constraint already handles this)
/// 2.  Calculate withdrawable amount (balance minus rent-exempt minimum)
/// 3.  Transfer lamports from vault PDA to copier via raw lamport manipulation
/// 4.  Update vault balance to 0 (or rent-exempt remainder)
/// 5.  Force-close any open position (set state = Closed, record loss)
/// 6.  Pause the vault
/// 7.  Emit EmergencyWithdrawEvent
pub fn handler(ctx: Context<EmergencyWithdraw>) -> Result<()> {
    let vault = &mut ctx.accounts.copier_vault;
    let clock = Clock::get()?;

    // ─────────────────────────────────────────────────────────────────────
    // 1. Calculate withdrawable balance
    // We must keep enough lamports to keep the account rent-exempt.
    // ─────────────────────────────────────────────────────────────────────
    let rent = Rent::get()?;
    let min_balance = rent.minimum_balance(8 + CopierVault::INIT_SPACE);
    let vault_lamports = vault.to_account_info().lamports();

    let withdrawable = vault_lamports.saturating_sub(min_balance);
    require_gt!(withdrawable, 0u64, VaultError::InsufficientBalance);

    // ─────────────────────────────────────────────────────────────────────
    // 2. Transfer lamports (raw manipulation — vault PDA has no signer seeds
    //    in this context, so we use the direct lamport mutation pattern)
    // ─────────────────────────────────────────────────────────────────────
    **vault.to_account_info().try_borrow_mut_lamports()? = vault_lamports
        .checked_sub(withdrawable)
        .ok_or(VaultError::MathOverflow)?;

    **ctx
        .accounts
        .copier
        .to_account_info()
        .try_borrow_mut_lamports()? = ctx
        .accounts
        .copier
        .to_account_info()
        .lamports()
        .checked_add(withdrawable)
        .ok_or(VaultError::MathOverflow)?;

    // ─────────────────────────────────────────────────────────────────────
    // 3. Update vault state
    // ─────────────────────────────────────────────────────────────────────
    let mut had_open_position = false;
    for slot in vault.active_positions.iter_mut() {
        if slot.state != PositionState::Closed {
            had_open_position = true;
            // Force-close the position with zero realized profit (we can't
            // actually execute the Jupiter swap here — backend handles cleanup).
            slot.state = PositionState::Closed;
            slot.size = 0;
            slot.last_updated = clock.unix_timestamp;
        }
    }

    if had_open_position {
        msg!("⚠️  Open position(s) force-closed by emergency withdrawal.");
    }

    vault.balance = 0;
    vault.is_paused = true; // vault must be manually resumed after emergency

    // ─────────────────────────────────────────────────────────────────────
    // 4. Emit event
    // ─────────────────────────────────────────────────────────────────────
    emit!(EmergencyWithdrawEvent {
        copier_vault: vault.key(),
        copier: vault.copier,
        admin: ctx.accounts.admin.key(),
        amount_withdrawn: withdrawable,
        had_open_position,
        timestamp: clock.unix_timestamp,
    });

    msg!("🚨 Emergency withdrawal executed!");
    msg!("  Vault          : {}", vault.key());
    msg!("  Copier         : {}", vault.copier);
    msg!("  Amount         : {} lamports", withdrawable);
    msg!("  Open position? : {}", had_open_position);

    Ok(())
}
