use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;
use anchor_spl::token::{self, CloseAccount, Token};

#[derive(Accounts)]
pub struct CloseVaultWsolAta<'info> {
    #[account(mut)]
    pub master: Signer<'info>,

    #[account(mut,
        seeds = [b"master_vault", master.key().as_ref()],
        bump = master_vault.bump,
        constraint = master_vault.master_wallet == master.key()
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

    /// CHECK: vault's wSOL ATA — validated by CPI call to token::close_account
    #[account(mut)]
    pub vault_wsol_ata: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<CloseVaultWsolAta>) -> Result<()> {
    let master_key = ctx.accounts.master.key();
    let bump_arr = [ctx.accounts.master_vault.bump];
    let master_vault_seeds: &[&[u8]] = &[b"master_vault", master_key.as_ref(), bump_arr.as_slice()];
    let signer_seeds: &[&[&[u8]]] = &[master_vault_seeds];

    token::close_account(CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        CloseAccount {
            account: ctx.accounts.vault_wsol_ata.to_account_info(),
            destination: ctx.accounts.master_vault.to_account_info(),
            authority: ctx.accounts.master_vault.to_account_info(),
        },
        signer_seeds,
    ))?;

    Ok(())
}
