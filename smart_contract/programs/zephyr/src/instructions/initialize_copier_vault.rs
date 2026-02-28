// smart_contract/programs/zephyr/src/instructions/initialize_copier_vault.rs

// Now links copier vault to Master execution Vault PDA

use anchor_lang::prelude::*;
use crate::state::config::Config;
use crate::state::risk_config::RiskConfig;
use crate::state::{copier_vault::{
        CopierVault,
        RiskParams,
        VaultStats,
    }, master_vault::{
        MasterExecutionVault,
        VaultCreatedEvent
    }
};
use crate::errors::VaultError;

/// Initialize a new copier vault linked to a Master Execution Vault
#[derive(Accounts)]
#[instruction(bump: u8)]
pub struct InitializeCopierVault<'info> {
    /// The copier creating the vault
    #[account(mut)]
    pub copier: Signer<'info>,

    /// CHECK: The master_wallet is used to derive the master_vault PDA, which is then validated.
    pub master_wallet: UncheckedAccount<'info>,
    
    /// The Master Execution Vault to copy from (mut: increment active_copier_count)
    /// CRITICAL: We link to the vault PDA, NOT the master wallet
    #[account(
        mut,
        seeds = [
            b"master_vault",
            master_wallet.key().as_ref(),
        ],
        bump = master_vault.bump,
        constraint = !master_vault.is_paused @ VaultError::MasterVaultPaused
    )]
    pub master_vault: Account<'info, MasterExecutionVault>,
    
    /// The copier vault PDA account to create
    /// Derived from: ["copier_vault", master_vault]
    #[account(
        init,
        payer = copier,
        space = 8 + CopierVault::INIT_SPACE,
        seeds = [
            b"vault",
            copier.key().as_ref(),
            master_vault.key().as_ref(), // links to master vault PDA
        ],
        bump
    )]
    pub copier_vault: Account<'info, CopierVault>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,

    /// Week 7: Protocol-level risk caps (must be initialized before copier vaults)
    #[account(
        seeds = [RiskConfig::SEED],
        bump = risk_config.bump
    )]
    pub risk_config: Account<'info, RiskConfig>,
    
    pub system_program: Program<'info, System>,
}

/// Handler for initialize_vault instruction
pub fn handler(
    ctx: Context<InitializeCopierVault>,
    risk_params: RiskParams,
) -> Result<()> {
    let config: &Account<'_, Config> = &ctx.accounts.config;
    let risk_config: &Account<'_, RiskConfig> = &ctx.accounts.risk_config;

    // Validate risk parameters against Config (legacy) and RiskConfig (Week 7 caps)
    require!(
        risk_params.max_loss_pct > 0 && risk_params.max_loss_pct <= config.max_risk_pct,
        VaultError::InvalidRiskParams
    );
    require!(
        risk_params.max_trade_size_pct > 0 && risk_params.max_trade_size_pct <= config.max_risk_pct,
        VaultError::InvalidRiskParams
    );
    require!(
        risk_params.max_drawdown_pct > 0 && risk_params.max_drawdown_pct <= config.max_risk_pct,
        VaultError::InvalidRiskParams
    );
    msg!("Validating risk: loss {} vs cap {}, trade {} vs cap {}, drawdown {} vs cap {}", 
        risk_params.max_loss_pct, risk_config.min_stop_loss_pct,
        risk_params.max_trade_size_pct, risk_config.max_trade_size_cap_pct,
        risk_params.max_drawdown_pct, risk_config.max_drawdown_cap_pct
    );

    // Week 7: Enforce RiskConfig protocol caps
    require!(
        risk_params.max_drawdown_pct <= risk_config.max_drawdown_cap_pct,
        VaultError::RiskExceedsCap
    );
    require!(
        risk_params.max_trade_size_pct <= risk_config.max_trade_size_cap_pct,
        VaultError::RiskExceedsCap
    );
    require!(
        risk_params.max_loss_pct >= risk_config.min_stop_loss_pct,
        VaultError::RiskExceedsCap
    );
    
    // Initialize copier vault state
    let copier_vault: &mut Account<'_, CopierVault> = &mut ctx.accounts.copier_vault;
    let clock: Clock = Clock::get()?;

    copier_vault.copier = ctx.accounts.copier.key();
    copier_vault.master_vault = ctx.accounts.master_vault.key(); // links to master vault PDA
    copier_vault.balance = 0;
    copier_vault.total_deposited = 0;
    copier_vault.risk_params = risk_params;

    // this sets total_trades, winning_trades, copy_count, e.t.c.,  to 0
    copier_vault.stats = VaultStats::default();

    copier_vault.is_paused = false;
    copier_vault.created_at = clock.unix_timestamp;
    copier_vault.bump = ctx.bumps.copier_vault;

    // Execution Architecture: increment active copier count for atomic vs slot path decision
    let master_vault = &mut ctx.accounts.master_vault;
    master_vault.active_copier_count = master_vault
        .active_copier_count
        .checked_add(1)
        .ok_or(VaultError::MathOverflow)?;

    // 🎯 EMIT EVENT (crucial for the "Vault-first" execution model)
    emit!(VaultCreatedEvent {
        master_vault: Some(ctx.accounts.master_vault.key()), // Provide the link
        copier_vault: Some(ctx.accounts.copier_vault.key()),
        master_wallet: None,
        copier_wallet: Some(ctx.accounts.copier.key()),
        timestamp: clock.unix_timestamp,
    });

    
    msg!("Copier Vault successfully linked to Master Vault: {}", ctx.accounts.master_vault.key());
    
    Ok(())
}