use crate::errors::VaultError;
use crate::instructions::WithdrawalEvent;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct WithdrawMaster<'info> {
    #[account(mut)]
    pub master: Signer<'info>,

    #[account(
        mut,
        seeds = [
            b"master_vault",
            master.key().as_ref(),
        ],
        bump = master_vault.bump,
        constraint = master_vault.master_wallet == master.key() @ VaultError::UnauthorizedMaster,
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<WithdrawMaster>, amount: u64) -> Result<()> {
    require_gt!(amount, 0, VaultError::InvalidTradeAmount);

    let vault = &mut ctx.accounts.master_vault;
    let master = &ctx.accounts.master;

    // Enforce rent exemption first
    let rent = Rent::get()?;
    let min_balance = rent.minimum_balance(8 + MasterExecutionVault::INIT_SPACE);

    let vault_lamports = vault.to_account_info().lamports();
    let available_physical = vault_lamports.saturating_sub(min_balance);

    // CRITICAL: We prioritize physical balance for withdrawals.
    // If total_deposits tracking is out of sync (e.g. profits, manual transfers),
    // we still allow the master to withdraw their SOL if it's physically there.
    require_gte!(available_physical, amount, VaultError::InsufficientBalance);

    let clock: Clock = Clock::get()?;
    let new_balance = vault_lamports
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;

    // Update internal tracking (total_deposits)
    // We decrement it by the amount, but cap it at 0 to avoid underflow
    // and to handle cases where balance > total_deposits (profits/manual funding).
    vault.total_deposits = vault.total_deposits.saturating_sub(amount);

    // Transfer SOL from vault PDA to master
    **vault.to_account_info().try_borrow_mut_lamports()? = vault_lamports
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;

    **master.to_account_info().try_borrow_mut_lamports()? = master
        .to_account_info()
        .lamports()
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;

    // Emit withdrawal event
    emit!(WithdrawalEvent {
        vault: vault.key(),
        withdrawer: master.key(),
        amount,
        new_balance,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Withdrew {} lamports from master vault. Remaining tracking balance: {}",
        amount,
        vault.total_deposits
    );

    Ok(())
}
