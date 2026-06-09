use crate::errors::VaultError;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;
use anchor_lang::solana_program::pubkey::Pubkey;
use anchor_spl::token::{self, Burn, CloseAccount, Mint, Token, TokenAccount};

const WSOL_MINT: Pubkey = Pubkey::from_str_const("So11111111111111111111111111111111111111112");

#[derive(Accounts)]
pub struct UnwrapVaultSol<'info> {
    #[account(mut)]
    pub master: Signer<'info>,

    #[account(mut,
        seeds = [b"master_vault", master.key().as_ref()],
        bump = master_vault.bump,
        constraint = master_vault.master_wallet == master.key()
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

    #[account(mut)]
    pub vault_wsol_ata: Account<'info, TokenAccount>,

    #[account(mut)]
    pub wsol_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<UnwrapVaultSol>) -> Result<()> {
    require_eq!(
        ctx.accounts.wsol_mint.key(),
        WSOL_MINT,
        VaultError::InvalidTradeAmount
    );

    let master_key = ctx.accounts.master.key();
    let bump_arr = [ctx.accounts.master_vault.bump];
    let seeds: &[&[u8]] = &[b"master_vault", master_key.as_ref(), bump_arr.as_slice()];
    let signer_seeds: &[&[&[u8]]] = &[seeds];

    let wsol_balance = ctx.accounts.vault_wsol_ata.amount;

    if wsol_balance > 0 {
        msg!("Burning {} wSOL tokens from vault ATA", wsol_balance);
        token::burn(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Burn {
                    mint: ctx.accounts.wsol_mint.to_account_info(),
                    from: ctx.accounts.vault_wsol_ata.to_account_info(),
                    authority: ctx.accounts.master_vault.to_account_info(),
                },
                signer_seeds,
            ),
            wsol_balance,
        )?;
    }

    msg!("Closing wSOL ATA, sending lamports to vault");
    token::close_account(CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        CloseAccount {
            account: ctx.accounts.vault_wsol_ata.to_account_info(),
            destination: ctx.accounts.master_vault.to_account_info(),
            authority: ctx.accounts.master_vault.to_account_info(),
        },
        signer_seeds,
    ))?;

    emit!(WsolUnwrappedEvent {
        master_vault: ctx.accounts.master_vault.key(),
        master: ctx.accounts.master.key(),
        amount: wsol_balance,
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!(
        "Unwrapped {} lamports of wSOL from vault {}",
        wsol_balance,
        ctx.accounts.master_vault.key()
    );

    Ok(())
}

#[event]
pub struct WsolUnwrappedEvent {
    pub master_vault: Pubkey,
    pub master: Pubkey,
    pub amount: u64,
    pub timestamp: i64,
}
