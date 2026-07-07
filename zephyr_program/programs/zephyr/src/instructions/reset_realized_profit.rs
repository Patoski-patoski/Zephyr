use crate::errors::VaultError;
use crate::state::copier_vault::CopierVault;
use crate::state::governance_config::GovernanceConfig;
use crate::state::master_vault::MasterExecutionVault;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct ResetRealizedProfit<'info> {
    /// Must be GovernanceConfig.primary_authority.
    #[account(
        constraint = governance_config.primary_authority == admin.key() @ VaultError::UnauthorizedAccess
    )]
    pub admin: Signer<'info>,

    #[account(
        seeds = [GovernanceConfig::SEED],
        bump = governance_config.bump,
    )]
    pub governance_config: Account<'info, GovernanceConfig>,

    /// The MasterExecutionVault to reset.
    #[account(
        mut,
        seeds = [
            b"master_vault",
            master_vault.master_wallet.as_ref(),
        ],
        bump = master_vault.bump,
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,
}

#[derive(Accounts)]
pub struct ResetCopierRealizedProfit<'info> {
    /// Must be GovernanceConfig.primary_authority.
    #[account(
        constraint = governance_config.primary_authority == admin.key() @ VaultError::UnauthorizedAccess
    )]
    pub admin: Signer<'info>,

    #[account(
        seeds = [GovernanceConfig::SEED],
        bump = governance_config.bump,
    )]
    pub governance_config: Account<'info, GovernanceConfig>,

    /// The CopierVault to reset.
    #[account(
        mut,
        seeds = [
            b"vault",
            copier_vault.copier.as_ref(),
            copier_vault.master_vault.as_ref(),
        ],
        bump = copier_vault.bump,
    )]
    pub copier_vault: Account<'info, CopierVault>,
}

#[event]
pub struct RealizedProfitResetEvent {
    pub vault: Pubkey,
    pub vault_type: String,
    pub old_value: i64,
    pub admin: Pubkey,
    pub timestamp: i64,
}

pub fn handler_master(ctx: Context<ResetRealizedProfit>) -> Result<()> {
    let vault = &mut ctx.accounts.master_vault;
    let clock = Clock::get()?;

    require!(
        vault.total_realized_profit != 0 || vault.high_water_mark != 0,
        VaultError::InvalidVaultState
    );

    let old_value = vault.total_realized_profit;
    vault.total_realized_profit = 0;
    vault.high_water_mark = 0;

    emit!(RealizedProfitResetEvent {
        vault: vault.key(),
        vault_type: "master".to_string(),
        old_value,
        admin: ctx.accounts.admin.key(),
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "reset total_realized_profit for master vault {} from {} to 0",
        vault.master_wallet,
        old_value,
    );

    Ok(())
}

pub fn handler_copier(ctx: Context<ResetCopierRealizedProfit>) -> Result<()> {
    let vault = &mut ctx.accounts.copier_vault;
    let clock = Clock::get()?;

    require!(
        vault.total_realized_profit != 0 || vault.high_water_mark != 0,
        VaultError::InvalidVaultState
    );

    let old_value = vault.total_realized_profit;
    vault.total_realized_profit = 0;
    vault.high_water_mark = 0;

    emit!(RealizedProfitResetEvent {
        vault: vault.key(),
        vault_type: "copier".to_string(),
        old_value,
        admin: ctx.accounts.admin.key(),
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "reset total_realized_profit for copier vault {} from {} to 0",
        vault.key(),
        old_value,
    );

    Ok(())
}
