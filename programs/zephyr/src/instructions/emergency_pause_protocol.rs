// smart_contract/programs/zephyr/src/instructions/emergency_pause_protocol.rs
//
// M4: Emergency admin toggles the global protocol kill switch.
//
// Only governance_config.emergency_admin can call this.
// primary_authority CANNOT call this — emergency powers are intentionally
// split so that a compromised authority key cannot unilaterally pause
// the protocol (only disable it).
//
// When emergency_pause_enabled = true:
//   ✋ BLOCKED  — initialize_master_vault, initialize_copier_vault,
//                  call_trade, mirror_trade, deposit
//   ✅ ALLOWED  — withdraw, emergency_withdraw, trigger_profit_take,
//                  trigger_stop_loss (users must always be able to exit)
//
// Note: RiskConfig.global_pause blocks only copy-trade opens.
//       This blocks the entire protocol.

use crate::errors::VaultError;
use crate::state::governance_config::GovernanceConfig;
use anchor_lang::prelude::*;

// Accounts

#[derive(Accounts)]
pub struct EmergencyPauseProtocol<'info> {
    /// Only emergency_admin can call this - NOT primary_authority.
    #[account(
        constraint = governance_config.emergency_admin == admin.key() @ VaultError::UnauthorizedEmergencyAdmin
    )]
    pub admin: Signer<'info>,

    #[account(
        mut,
        seeds = [GovernanceConfig::SEED],
        bump = governance_config.bump,
    )]
    pub governance_config: Account<'info, GovernanceConfig>,
}

// Events
#[event]

pub struct ProtocolEmergencyPauseToggled {
    /// true = paused, false = resumed
    pub enabled: bool,
    pub admin: Pubkey,
    pub timestamp: i64,
}

// Handler

pub fn handler(ctx: Context<EmergencyPauseProtocol>, enable: bool) -> Result<()> {
    let gc = &mut ctx.accounts.governance_config;
    let clock = Clock::get()?;
 
    gc.emergency_pause_enabled = enable;
    gc.updated_at = clock.unix_timestamp;
 
    emit!(ProtocolEmergencyPauseToggled {
        enabled: enable,
        admin: ctx.accounts.admin.key(),
        timestamp: clock.unix_timestamp,
    });
 
    if enable {
        msg!("🚨 PROTOCOL EMERGENCY PAUSE ENABLED — all new operations are blocked.");
        msg!("   Users may still withdraw and trigger stop-loss / profit-take.");
        msg!("   Emergency admin: {}", ctx.accounts.admin.key());
    } else {
        msg!("✅ Protocol emergency pause LIFTED — operations resumed normally.");
        msg!("   Emergency admin: {}", ctx.accounts.admin.key());
    }
 
    Ok(())
}