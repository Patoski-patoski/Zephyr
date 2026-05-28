use crate::errors::VaultError;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct WrapVaultSol<'info> {
    #[account(mut)]
    pub master: Signer<'info>,

    #[account(mut)]
    pub master_vault: Account<'info, MasterExecutionVault>,

    /// CHECK: Validated via ATA derivation
    #[account(mut)]
    pub vault_wsol_ata: UncheckedAccount<'info>,
}

pub fn handler(ctx: Context<WrapVaultSol>, amount: u64) -> Result<()> {
    let vault_info = ctx.accounts.master_vault.to_account_info();
    let ata_info = ctx.accounts.vault_wsol_ata.to_account_info();

    let rent_exempt = Rent::get()?.minimum_balance(vault_info.data_len());
    let spendable = vault_info.lamports().saturating_sub(rent_exempt);
    require!(spendable >= amount, VaultError::InsufficientBalance);

    let vault_lamports = vault_info.lamports();
    let ata_lamports = ata_info.lamports();
    let new_vault = vault_lamports
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;
    let new_ata = ata_lamports
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;

    **vault_info.try_borrow_mut_lamports()? = new_vault;
    **ata_info.try_borrow_mut_lamports()? = new_ata;

    Ok(())
}
