use crate::errors::VaultError;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;
use anchor_lang::system_program;

#[event]
pub struct DepositMasterEvent {
    pub vault: Pubkey,
    pub master: Pubkey,
    pub amount: u64,
    pub new_total_deposits: u64,
    pub timestamp: i64,
}

#[derive(Accounts)]
pub struct DepositMaster<'info> {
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

pub fn handler(ctx: Context<DepositMaster>, amount: u64) -> Result<()> {
    require_gt!(amount, 0, VaultError::InvalidTradeAmount);

    let vault = &mut ctx.accounts.master_vault;

    // Transfer SOL from master to vault PDA
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.master.to_account_info(),
                to: vault.to_account_info(),
            },
        ),
        amount,
    )?;

    // Update internal tracking
    // We use total_deposits as the current balance for simplicity in this version
    vault.total_deposits = vault
        .total_deposits
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;

    let clock: Clock = Clock::get()?;
    let new_total = vault.total_deposits;

    emit!(DepositMasterEvent {
        vault: vault.key(),
        master: ctx.accounts.master.key(),
        amount,
        new_total_deposits: new_total,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Deposited {} lamports to master vault. New tracking balance: {}",
        amount,
        new_total
    );

    Ok(())
}
