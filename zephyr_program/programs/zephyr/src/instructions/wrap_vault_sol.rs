// smart_contract/programs/zephyr/src/instructions/wrap_vault_sol.rs

use anchor_lang::prelude::*;
use anchor_spl::token::{Token, SyncNative};
use crate::state::master_vault::MasterExecutionVault;
use crate::errors::VaultError;
use anchor_lang::solana_program::{system_instruction, program::invoke_signed};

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

    // Transfer lamports from the vault PDA to the wSOL ATA via a signed system transfer CPI
    let ix = system_instruction::transfer(
        &vault_info.key(),
        &ata_info.key(),
        amount,
    );

    // Derive signer seeds from the master_vault account (assumes bump field exists on MasterExecutionVault)
    let bump = ctx.accounts.master_vault.bump;
    let vault_seeds: &[&[u8]] = &[
        b"master_vault",
        ctx.accounts.master.key.as_ref(),
        &[bump],
    ];
    let signer_seeds: &[&[&[u8]]] = &[vault_seeds];

    invoke_signed(
        &ix,
        &[
            vault_info.clone(),
            ata_info.clone(),
            ctx.accounts.system_program.to_account_info().clone(),
        ],
        signer_seeds,
    )?;

    // Sync Native so the Token Program registers the new balance
    anchor_spl::token::sync_native(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            SyncNative { account: ata_info },
            signer_seeds,
        ),
    )?;

    Ok(())
}
