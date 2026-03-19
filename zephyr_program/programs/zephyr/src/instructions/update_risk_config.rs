// smart_contract/programs/zephyr/src/instructions/update_risk_config.rs
// Week 7: Authority-only updates to RiskConfig

use crate::errors::VaultError;
use crate::state::risk_config::RiskConfig;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct UpdateRiskConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [RiskConfig::SEED],
        bump = risk_config.bump,
        has_one = authority @ VaultError::UnauthorizedAccess
    )]
    pub risk_config: Account<'info, RiskConfig>,
}

#[allow(clippy::too_many_arguments)]
pub fn handler(
    ctx: Context<UpdateRiskConfig>,
    max_drawdown_cap_pct: Option<u8>,
    max_trade_size_cap_pct: Option<u8>,
    max_daily_loss_bps_cap: Option<u16>,
    max_stop_loss_bps_cap: Option<u16>,
    min_stop_loss_pct: Option<u8>,
    min_vault_deposit_lamports: Option<u64>,
    emergency_risk_override: Option<bool>,
    global_pause: Option<bool>,
    new_authority: Option<Pubkey>,
    new_admin: Option<Pubkey>,
) -> Result<()> {
    let risk_config = &mut ctx.accounts.risk_config;
    let clock = Clock::get()?;

    if let Some(v) = max_drawdown_cap_pct {
        require!(v > 0 && v <= 100, VaultError::InvalidRiskParams);
        risk_config.max_drawdown_cap_pct = v;
    }
    if let Some(v) = max_trade_size_cap_pct {
        require!(v > 0 && v <= 100, VaultError::InvalidRiskParams);
        risk_config.max_trade_size_cap_pct = v;
    }
    if let Some(v) = max_daily_loss_bps_cap {
        risk_config.max_daily_loss_bps_cap = v;
    }
    if let Some(v) = max_stop_loss_bps_cap {
        risk_config.max_stop_loss_bps_cap = v;
    }
    if let Some(v) = min_stop_loss_pct {
        require!(v > 0 && v <= 100, VaultError::InvalidRiskParams);
        risk_config.min_stop_loss_pct = v;
    }
    if let Some(v) = min_vault_deposit_lamports {
        risk_config.min_vault_deposit_lamports = v;
    }
    if let Some(v) = emergency_risk_override {
        risk_config.emergency_risk_override = v;
    }
    if let Some(v) = global_pause {
        risk_config.global_pause = v;
    }
    if let Some(v) = new_authority {
        risk_config.authority = v;
    }
    if let Some(v) = new_admin {
        risk_config.admin = v;
    }

    risk_config.updated_at = clock.unix_timestamp;

    msg!("RiskConfig updated");
    Ok(())
}
