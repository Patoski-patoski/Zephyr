// smart_contract/programs/zephyr/src/instructions/update_fee_wallet.rs

use anchor_lang::prelude::*;
use crate::state::config::Config;
use crate::errors::VaultError;

/// Update the fee wallet address
/// CRITICAL: This enables migration from simple wallet → multisig → DAO treasury
#[derive(Accounts)]
pub struct UpdateFeeWallet<'info> {
    /// The current authority
    #[account(mut)]
    pub authority: Signer<'info>,
    
    /// The Config to update
    #[account(
        mut,
        seeds = [Config::SEED],
        bump = config.bump,
        has_one = authority @ VaultError::UnauthorizedAccess
    )]
    pub config: Account<'info, Config>,
    
    /// CHECK: The new fee wallet (can be any Pubkey)
    /// We don't validate this account because it could be a multisig or program
    pub new_fee_wallet: UncheckedAccount<'info>,
}

/// Event emitted when fee wallet is updated
/// Important for tracking governance transitions
#[event]
pub struct FeeWalletUpdated {
    pub old_wallet: Pubkey,
    pub new_wallet: Pubkey,
    pub updated_by: Pubkey,
    pub timestamp: i64,
}

/// Update the fee wallet address
pub fn handler(ctx: Context<UpdateFeeWallet>) -> Result<()> {
    let config: &mut Account<'_, Config> = &mut ctx.accounts.config;
    let clock: Clock = Clock::get()?;
    
    let old_wallet: Pubkey = config.fee_wallet;
    let new_wallet: Pubkey = ctx.accounts.new_fee_wallet.key();
    
    // Prevent accidentally setting to the same address
    require_neq!(
        old_wallet,
        new_wallet,
        VaultError::InvalidFeeConfig
    );
    
    // Update the fee wallet
    config.fee_wallet = new_wallet;
    
    // Emit event for transparency
    emit!(FeeWalletUpdated {
        old_wallet,
        new_wallet,
        updated_by: ctx.accounts.authority.key(),
        timestamp: clock.unix_timestamp,
    });
    
    msg!("🔄 Fee wallet migrated:");
    msg!("  Old: {}", old_wallet);
    msg!("  New: {}", new_wallet);
    msg!("  By: {}", ctx.accounts.authority.key());
    
    Ok(())
}