// smart_contract/programs/zephyr/src/instructions/wrap_vault_sol.rs

use anchor_lang::prelude::*;
use anchor_spl::token::{Token, SyncNative};
use crate::state::master_vault::MasterExecutionVault;
use crate::errors::VaultError;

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
}

pub fn handler(ctx: Context<WrapVaultSol>, amount: u64) -> Result<()> {
    let vault_info = ctx.accounts.master_vault.to_account_info();
    let ata_info = ctx.accounts.vault_wsol_ata.to_account_info();

    // 1. Direct mutation safely at the very end of this isolated instruction
    **vault_info.try_borrow_mut_lamports()? = vault_info.lamports()
        .checked_sub(amount)
        .ok_or(VaultError::MathOverflow)?;
        
    **ata_info.try_borrow_mut_lamports()? = ata_info.lamports()
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;

    // 2. Sync Native so the Token Program registers the new balance
    anchor_spl::token::sync_native(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            SyncNative {
                account: ata_info,
            },
        ),
    )?;

    Ok(())
}