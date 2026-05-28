// smart_contract/programs/zephyr/src/instructions/wrap_vault_sol.rs

use crate::errors::VaultError;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;
use anchor_lang::solana_program::{program::invoke_signed, system_instruction};
use anchor_spl::token::{SyncNative, Token};

#[derive(Accounts)]
pub struct WrapVaultSol<'info> {
    #[account(mut)]
    pub master: Signer<'info>,

    #[account(mut)]
    pub master_vault: Account<'info, MasterExecutionVault>,

    /// CHECK: Validated on-chain or via derivation
    #[account(mut)]
    pub vault_wsol_ata: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<WrapVaultSol>, amount: u64) -> Result<()> {
    let vault_info = ctx.accounts.master_vault.to_account_info();
    let ata_info = ctx.accounts.vault_wsol_ata.to_account_info();
    let system_program = ctx.accounts.system_program.to_account_info();

    require!(
        vault_info.lamports() >= amount,
        VaultError::InsufficientBalance
    );

    let bump = ctx.accounts.master_vault.bump;
    let vault_seeds: &[&[u8]] = &[b"master_vault", ctx.accounts.master.key.as_ref(), &[bump]];
    let signer_seeds: &[&[&[u8]]] = &[vault_seeds];

    // CPI to System Program: vault PDA signs to transfer SOL to wSOL ATA
    invoke_signed(
        &system_instruction::transfer(&vault_info.key(), &ata_info.key(), amount),
        &[vault_info.clone(), ata_info.clone(), system_program],
        signer_seeds,
    )?;

    // Sync Native so the Token Program registers the new balance
    anchor_spl::token::sync_native(CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        SyncNative { account: ata_info },
        signer_seeds,
    ))?;

    Ok(())
}
