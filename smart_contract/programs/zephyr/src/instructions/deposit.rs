// smart_contract/programs/zephyr/src/instructions/deposit.rs

use crate::errors::VaultError;
use crate::state::config::Config;
use crate::state::copier_vault::CopierVault;
use crate::state::risk_config::RiskConfig;
use crate::utils::risk_checks::RiskChecker;
use anchor_lang::prelude::*;
use anchor_lang::system_program;

/// Deposit SOL into a copier vault
#[derive(Accounts)]
pub struct Deposit<'info> {
    /// The copier who owns the vault (must sign)
    #[account(mut)]
    pub copier: Signer<'info>,

    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Account<'info, Config>,

    /// Week 7: Min deposit enforced for first deposit
    #[account(seeds = [RiskConfig::SEED], bump = risk_config.bump)]
    pub risk_config: Account<'info, RiskConfig>,

    /// The vault account to deposit into
    #[account(
        mut,
        seeds = [
            b"vault",
            copier.key().as_ref(),
            vault.master_vault.as_ref(), // Derived from stored state
        ],
        bump = vault.bump,
        constraint = vault.copier == copier.key() @ VaultError::UnauthorizedAccess
    )]
    pub vault: Account<'info, CopierVault>,

    /// System program for SOL transfers
    pub system_program: Program<'info, System>,
}

// Emitted when SOL is deposited to a vault
#[event]
pub struct DepositEvent {
    pub vault: Pubkey,
    pub depositor: Pubkey,
    pub amount: u64,
    pub new_balance: u64,
    pub timestamp: i64,
}

/// Handler for deposit instruction
pub fn handler(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    require_gt!(amount, 0, VaultError::InvalidTradeAmount);

    let vault: &mut Account<'_, CopierVault> = &mut ctx.accounts.vault;
    let risk_config: &Account<'_, RiskConfig> = &ctx.accounts.risk_config;

    // Week 7: First deposit must meet minimum
    if vault.total_deposited == 0 {
        require!(
            amount >= risk_config.min_vault_deposit_lamports,
            VaultError::DepositBelowMinimum
        );
    }
    let clock: Clock = Clock::get()?;

    // Transfer SOL from copier to vault PDA

    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.copier.to_account_info(),
                to: vault.to_account_info(),
            },
        ),
        amount,
    )?;

    // 2. Update Vault Internal State
    vault.balance = vault
        .balance
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;

    vault.total_deposited = vault
        .total_deposited
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;

    // 3. Update High-Water Mark
    // We update the peak on depsoit so that the drawdown is measured
    // from the new, higher balance.
    RiskChecker::update_peak_balance(vault);

    // Sync daily tracking
    RiskChecker::sync_daily_loss(vault, clock.unix_timestamp);

    // 🎯 EMIT EVENT
    emit!(DepositEvent {
        vault: vault.key(),
        depositor: ctx.accounts.copier.key(),
        amount,
        new_balance: vault.balance,
        timestamp: clock.unix_timestamp,
    });

    msg!("Deposited successful. New balance: {}", vault.balance);
    msg!(
        "Deposited {} lamports to vault {}",
        amount,
        ctx.accounts.vault.key()
    );

    Ok(())
}
