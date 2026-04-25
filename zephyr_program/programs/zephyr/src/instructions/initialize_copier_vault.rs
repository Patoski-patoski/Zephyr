// smart_contract/programs/zephyr/src/instructions/initialize_vault.rs

// Now links copier vault to Master execution Vault PDA

use crate::errors::VaultError;
use crate::state::config::Config;
use crate::state::risk_config::RiskConfig;
use crate::state::{
    copier_vault::{CopierVault, RiskParams, VaultStats},
    master_vault::{MasterExecutionVault, VaultCreatedEvent},
};
use crate::state::{PositionData, PositionState};
use anchor_lang::prelude::*;

/// Initialize a new copier vault linked to a Master Execution Vault
#[derive(Accounts)]
#[instruction(bump: u8)]
pub struct InitializeCopierVault<'info> {
    /// Copier wallet - pays rent and owns the vault.
    #[account(mut)]
    pub copier: Signer<'info>,

    /// CHECK: The master_wallet is used to derive the master_vault PDA, which is then validated.
    pub master_wallet: UncheckedAccount<'info>,

    /// The copier vault PDA being initialized
    /// Derived from: ["vault", master_vault]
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
    pub vault: Account<'info, CopierVault>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,

    /// The master execution vault this copier is following.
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
    // Stop-loss configuration (0 = disabled)
    stop_loss_trigger_bps: u16,
    stop_loss_sell_bps: u16,
    // Daily loss limit (0 = disabled)
    daily_loss_limit_bps: u16,
) -> Result<()> {
    let risk_config: &Account<'_, RiskConfig> = &ctx.accounts.risk_config;

    // Prevent self-copying: copier cannot copy their own master vault
    require!(
        ctx.accounts.copier.key() != ctx.accounts.master_wallet.key(),
        VaultError::CannotCopySelf
    );

    // Validate risk parameters against RiskConfig (Week 7 caps)
    require!(
        risk_params.max_loss_pct > 0 && risk_params.max_loss_pct <= 100,
        VaultError::InvalidRiskParams
    );
    require!(
        risk_params.max_trade_size_pct > 0 && risk_params.max_trade_size_pct <= 100,
        VaultError::InvalidRiskParams
    );
    require!(
        risk_params.max_drawdown_pct > 0 && risk_params.max_drawdown_pct <= 100,
        VaultError::InvalidRiskParams
    );

    // Week 7: Enforce RiskConfig protocol caps
    require!(!risk_config.global_pause, VaultError::GlobalPause);
    require!(
        risk_params.max_drawdown_pct <= risk_config.max_drawdown_cap_pct,
        VaultError::RiskParamExceedsCap
    );
    require!(
        risk_params.max_trade_size_pct <= risk_config.max_trade_size_cap_pct,
        VaultError::RiskParamExceedsCap
    );
    require!(
        risk_params.max_loss_pct >= risk_config.min_stop_loss_pct,
        VaultError::RiskParamExceedsCap
    );

    if daily_loss_limit_bps > 0 {
        require!(
            daily_loss_limit_bps <= risk_config.max_daily_loss_bps_cap,
            VaultError::RiskParamExceedsCap
        );
    }

    if stop_loss_sell_bps > 0 {
        require!(
            daily_loss_limit_bps <= risk_config.max_daily_loss_bps_cap,
            VaultError::RiskParamExceedsCap
        )
    }

    if stop_loss_trigger_bps > 0 {
        require!(
            stop_loss_sell_bps <= risk_config.max_stop_loss_bps_cap,
            VaultError::RiskParamExceedsCap
        );
        // sell_bps must be 1–10_000 (1 bps to 100%)
        require!(
            stop_loss_sell_bps > 0 && stop_loss_sell_bps <= 10_000,
            VaultError::InvalidTakeProfitParameters
        )
    }

    // Initialize copier vault state
    let vault: &mut Account<'_, CopierVault> = &mut ctx.accounts.vault;
    let clock: Clock = Clock::get()?;

    vault.copier = ctx.accounts.copier.key();
    vault.master_vault = ctx.accounts.master_vault.key(); // links to master vault PDA
    vault.balance = 0;
    vault.total_deposited = 0;
    vault.risk_params = risk_params;

    // this sets total_trades, winning_trades, copy_count, e.t.c.,  to 0
    vault.stats = VaultStats::default();

    vault.is_paused = false;
    vault.copy_active = true;
    vault.allow_reentry_after_full_exit = true;
    vault.created_at = clock.unix_timestamp;
    vault.bump = ctx.bumps.vault;

    // Position tracking
    vault.last_synced_position_id = 0;
    vault.current_position = PositionData {
        position_id: 0,
        entry_price: 0,
        size: 0,
        state: PositionState::Closed,
        realized_profit: 0,
        profit_taken: false,
        opened_at: clock.unix_timestamp,
        last_updated: clock.unix_timestamp,
    };

    // Profit-taking (disabled by default)
    vault.take_profit_trigger_bps = 0;
    vault.take_profit_sell_bps = 0;

    // Copy control
    vault.copy_active = true;
    vault.allow_reentry_after_full_exit = true;

    // Cumulative performance
    vault.total_realized_profit = 0;
    vault.high_water_mark = 0;

    // -----------------------------------------------------
    // Stop-loss and Daily Loss fields
    // -----------------------------------------------------
    vault.stop_loss_trigger_bps = stop_loss_trigger_bps;
    vault.stop_loss_sell_bps = stop_loss_sell_bps;
    vault.daily_loss_limit_bps = daily_loss_limit_bps;
    vault.daily_loss_lamports = 0;
    vault.daily_loss_reset_timestamp = clock.unix_timestamp;
    vault.daily_loss_start_balance = 0;
    vault.last_day_reset = clock.unix_timestamp;

    // Execution Architecture: increment active copier count for atomic vs slot path decision
    let master_vault: &mut Account<'_, MasterExecutionVault> = &mut ctx.accounts.master_vault;
    master_vault.active_copier_count = master_vault
        .active_copier_count
        .checked_add(1)
        .ok_or(VaultError::MathOverflow)?;

    // 🎯 EMIT EVENT (crucial for the "Vault-first" execution model)
    emit!(VaultCreatedEvent {
        master_vault: Some(ctx.accounts.master_vault.key()), // Provide the link
        copier_vault: Some(ctx.accounts.vault.key()),
        master_wallet: None,
        copier_wallet: Some(ctx.accounts.copier.key()),
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Copier Vault successfully linked to Master Vault: {}",
        ctx.accounts.master_vault.key()
    );

    Ok(())
}
