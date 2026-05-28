use crate::errors::VaultError;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;
use anchor_spl::token::{SyncNative, Token};

#[derive(Accounts)]
pub struct WrapVaultSol<'info> {
    #[account(mut)]
    pub master: Signer<'info>,

    #[account(mut)]
    pub master_vault: Account<'info, MasterExecutionVault>,

    /// CHECK: Validated via ATA derivation
    #[account(mut)]
    pub vault_wsol_ata: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<WrapVaultSol>, amount: u64) -> Result<()> {
    let vault_info = ctx.accounts.master_vault.to_account_info();
    let ata_info = ctx.accounts.vault_wsol_ata.to_account_info();

    let rent_exempt = Rent::get()?.minimum_balance(vault_info.data_len());
    let spendable = vault_info.lamports().saturating_sub(rent_exempt);
    require!(spendable >= amount, VaultError::InsufficientBalance);

    // Direct lamport transfer from vault PDA (ZEPH-owned) to wSOL ATA (any account)
    **vault_info.try_borrow_mut_lamports()? = vault_info
        .lamports()
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;
    **ata_info.try_borrow_mut_lamports()? = ata_info
        .lamports()
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;

    // SyncNative — no signer required, just updates the token amount from lamports
    anchor_spl::token::sync_native(CpiContext::new(
        ctx.accounts.token_program.to_account_info(),
        SyncNative { account: ata_info },
    ))?;

    Ok(())
}
