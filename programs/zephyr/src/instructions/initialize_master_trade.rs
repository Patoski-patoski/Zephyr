use crate::state::master_trade::MasterTrade;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct InitializeMasterTrade<'info> {
    #[account(mut)]
    pub master: Signer<'info>,

    #[account(
        seeds = [b"master_vault", master.key().as_ref()],
        bump = master_vault.bump,
        constraint = master_vault.master_wallet == master.key(),
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,

    #[account(
        init,
        payer = master,
        space = 8 + MasterTrade::INIT_SPACE,
        seeds = [MasterTrade::SEED, master_vault.key().as_ref()],
        bump,
    )]
    pub master_trade: Account<'info, MasterTrade>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<InitializeMasterTrade>) -> Result<()> {
    let master_trade = &mut ctx.accounts.master_trade;
    master_trade.master_vault = ctx.accounts.master_vault.key();
    master_trade.bump = ctx.bumps.master_trade;
    msg!("MasterTrade account initialized.");
    Ok(())
}
