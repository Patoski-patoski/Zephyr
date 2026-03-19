// smart_contract/programs/zephyr/src/instructions/update_risk_params.rs
//
// Week 7: Copier-only instruction to update vault-level risk parameters.
// Validates new params against current RiskConfig caps.

use crate::errors::VaultError;
use crate::state::copier_vault::{CopierVault, RiskParams};
use crate::state::risk_config::RiskConfig;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct UpdateRiskParams<'info> {
    /// The copier who owns the vault.
    pub copier: Signer<'info>,

    /// The copier vault to update.
    #[account(
        mut,
        seeds = [
            b"vault",
            copier.key().as_ref(),
            copier_vault.master_vault.as_ref(),
        ],
        bump = copier_vault.bump,
        constraint = copier_vault.copier == copier.key() @ VaultError::UnauthorizedAccess,
    )]
    pub copier_vault: Account<'info, CopierVault>,

    /// Protocol risk config — new params must not exceed these caps.
    #[account(seeds = [RiskConfig::SEED], bump = risk_config.bump)]
    pub risk_config: Account<'info, RiskConfig>,
}

#[event]
pub struct RiskParamsUpdatedEvent {
    pub copier_vault: Pubkey,
    pub old_params: RiskParams,
    pub new_params: RiskParams,
    pub timestamp: i64,
}

pub fn handler(
    ctx: Context<UpdateRiskParams>,
    new_risk_params: Option<RiskParams>,
    new_stop_loss_trigger_bps: Option<u16>,
    new_stop_loss_sell_bps: Option<u16>,
    new_daily_loss_limit_bps: Option<u16>,
) -> Result<()> {
    let vault = &mut ctx.accounts.copier_vault;
    let risk_config = &ctx.accounts.risk_config;
    let clock = Clock::get()?;

    let old_params = vault.risk_params;

    if let Some(params) = new_risk_params {
        // Validate against RiskConfig caps
        require!(
            params.max_loss_pct > 0 && params.max_loss_pct <= 100,
            VaultError::InvalidRiskParams
        );
        require!(
            params.max_trade_size_pct > 0 && params.max_trade_size_pct <= 100,
            VaultError::InvalidRiskParams
        );
        require!(
            params.max_drawdown_pct > 0 && params.max_drawdown_pct <= 100,
            VaultError::InvalidRiskParams
        );

        require!(
            params.max_drawdown_pct <= risk_config.max_drawdown_cap_pct,
            VaultError::RiskParamExceedsCap
        );
        require!(
            params.max_trade_size_pct <= risk_config.max_trade_size_cap_pct,
            VaultError::RiskParamExceedsCap
        );
        require!(
            params.max_loss_pct >= risk_config.min_stop_loss_pct,
            VaultError::RiskParamExceedsCap
        );

        vault.risk_params = params;
    }

    if let Some(bps) = new_stop_loss_trigger_bps {
        if bps > 0 {
            require!(
                bps <= risk_config.max_stop_loss_bps_cap,
                VaultError::RiskParamExceedsCap
            );
        }
        vault.stop_loss_trigger_bps = bps;
    }

    if let Some(bps) = new_stop_loss_sell_bps {
        if bps > 0 {
            require!(bps <= 10_000, VaultError::InvalidTakeProfitParameters);
        }
        vault.stop_loss_sell_bps = bps;
    }

    if let Some(bps) = new_daily_loss_limit_bps {
        if bps > 0 {
            require!(
                bps <= risk_config.max_daily_loss_bps_cap,
                VaultError::RiskParamExceedsCap
            );
        }
        vault.daily_loss_limit_bps = bps;
    }

    emit!(RiskParamsUpdatedEvent {
        copier_vault: vault.key(),
        old_params,
        new_params: vault.risk_params,
        timestamp: clock.unix_timestamp,
    });

    msg!("✅ Risk parameters updated for vault {}", vault.key());
    Ok(())
}
