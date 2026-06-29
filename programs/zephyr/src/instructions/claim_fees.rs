use crate::errors::VaultError;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;

/// Event emitted when fees are claimed from master vault
#[event]
pub struct FeeClaimedEvent {
    pub master_vault: Pubkey,
    pub master_wallet: Pubkey,
    pub amount_claimed: u64,
    pub remaining_fees: u64,
    pub timestamp: i64,
}

#[derive(Accounts)]
pub struct ClaimFees<'info> {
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

pub fn handler(ctx: Context<ClaimFees>, amount: u64) -> Result<()> {
    require_gt!(amount, 0, VaultError::InvalidTradeAmount);

    let vault = &mut ctx.accounts.master_vault;
    let master = &ctx.accounts.master;

    // 1. Enforce rent exemption for physical withdrawal
    let rent = Rent::get()?;
    let min_balance = rent.minimum_balance(8 + MasterExecutionVault::INIT_SPACE);

    let vault_lamports = vault.to_account_info().lamports();
    let available_physical = vault_lamports.saturating_sub(min_balance);

    // 2. Validate that the requested amount is physically available
    require_gte!(available_physical, amount, VaultError::InsufficientBalance);

    // 3. Update internal fee counter.
    // We use saturating_sub to handle cases where tracking is out of sync.
    // This allows the master to claim fees even if the counter was previously higher than reality.
    vault.total_fees_earned = vault.total_fees_earned.saturating_sub(amount);

    // 4. Perform the physical SOL transfer
    **vault.to_account_info().try_borrow_mut_lamports()? = vault_lamports
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;

    **master.to_account_info().try_borrow_mut_lamports()? = master
        .to_account_info()
        .lamports()
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;

    msg!(
        "Claimed {} lamports from master vault. Remaining fees: {}",
        amount,
        vault.total_fees_earned
    );

    emit!(FeeClaimedEvent {
        master_vault: vault.key(),
        master_wallet: master.key(),
        amount_claimed: amount,
        remaining_fees: vault.total_fees_earned,
        timestamp: Clock::get()?.unix_timestamp,
    });

    Ok(())
}
