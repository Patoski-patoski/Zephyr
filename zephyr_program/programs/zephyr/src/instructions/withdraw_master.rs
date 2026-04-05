use crate::errors::VaultError;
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

    // Check internal tracking balance first (repurposed total_deposits)
    require_gte!(vault.total_deposits, amount, VaultError::InsufficientBalance);

    // Enforce rent exemption
    let rent = Rent::get()?;
    let min_balance = rent.minimum_balance(8 + MasterExecutionVault::INIT_SPACE);

    let vault_lamports = vault.to_account_info().lamports();
    let available_physical = vault_lamports.saturating_sub(min_balance);

    require_gte!(available_physical, amount, VaultError::InsufficientBalance);

    // Transfer SOL from vault PDA to master
    **vault.to_account_info().try_borrow_mut_lamports()? = vault_lamports
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;

    **master.to_account_info().try_borrow_mut_lamports()? = master
        .to_account_info()
        .lamports()
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;

    // Update internal tracking
    vault.total_deposits = vault
        .total_deposits
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;

    msg!("Withdrew {} lamports from master vault capital. Remaining tracking balance: {}", amount, vault.total_deposits);

    Ok(())
}
