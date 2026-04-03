// smart_contract/programs/zephyr/src/instructions/update_tier_config.rs
//
// M3: Authority-only instruction to update TierConfig thresholds and splits.
// Follows the exact same pattern as update_risk_config.rs (Option<T> per field).
//
// Post-update invariants enforced:
//   • trader_fee_bps per tier must be in range (5000, 9999]
//   • Fee splits must be non-decreasing across tiers (Community ≤ Rising ≤ … ≤ Institutional)
//   • Max drawdown must be non-increasing across tiers (higher tier = tighter cap)
//   • Volume thresholds must be strictly increasing across tiers

use crate::errors::VaultError;
use crate::state::tier_config::TierConfig;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct UpdateTierConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [TierConfig::SEED],
        bump = tier_config.bump,
        has_one = authority @ VaultError::UnauthorizedAccess
    )]
    pub tier_config: Account<'info, TierConfig>,
}

#[allow(clippy::too_many_arguments)]
pub fn handler(
    ctx: Context<UpdateTierConfig>,
    // ── Tier 1 ────────────────────────────────────────────────────────────
    community_min_trades: Option<u32>,
    community_min_volume_usd: Option<u64>,
    community_min_activity_days: Option<u16>,
    community_min_win_rate_bps: Option<u16>,
    community_max_drawdown_bps: Option<u16>,
    community_min_copiers: Option<u32>,
    community_trader_fee_bps: Option<u16>,
    // ── Tier 2 ────────────────────────────────────────────────────────────
    rising_min_trades: Option<u32>,
    rising_min_volume_usd: Option<u64>,
    rising_min_track_record_days: Option<u16>,
    rising_min_win_rate_bps: Option<u16>,
    rising_max_drawdown_bps: Option<u16>,
    rising_min_aum_usd: Option<u64>,
    rising_min_copier_retention_bps: Option<u16>,
    rising_trader_fee_bps: Option<u16>,
    // ── Tier 3 ────────────────────────────────────────────────────────────
    verified_min_trades: Option<u32>,
    verified_min_volume_usd: Option<u64>,
    verified_min_track_record_days: Option<u16>,
    verified_min_win_rate_bps: Option<u16>,
    verified_max_drawdown_bps: Option<u16>,
    verified_min_aum_usd: Option<u64>,
    verified_min_copiers: Option<u32>,
    verified_trader_fee_bps: Option<u16>,
    // ── Tier 4 ────────────────────────────────────────────────────────────
    elite_min_volume_usd: Option<u64>,
    elite_min_aum_usd: Option<u64>,
    elite_min_track_record_days: Option<u16>,
    elite_max_drawdown_bps: Option<u16>,
    elite_min_copiers: Option<u32>,
    elite_trader_fee_bps: Option<u16>,
    // ── Tier 5 ────────────────────────────────────────────────────────────
    institutional_min_volume_usd: Option<u64>,
    institutional_min_aum_usd: Option<u64>,
    institutional_min_track_record_days: Option<u16>,
    institutional_max_drawdown_bps: Option<u16>,
    institutional_trader_fee_bps: Option<u16>,
    // ── Admin ─────────────────────────────────────────────────────────────
    new_authority: Option<Pubkey>,
    new_admin: Option<Pubkey>,
) -> Result<()> {
    let tc = &mut ctx.accounts.tier_config;
    let clock = Clock::get()?;

    // Tier 1
    if let Some(v) = community_min_trades {
        tc.community_min_trades = v;
    }
    if let Some(v) = community_min_volume_usd {
        tc.community_min_volume_usd = v;
    }
    if let Some(v) = community_min_activity_days {
        tc.community_min_activity_days = v;
    }
    if let Some(v) = community_min_win_rate_bps {
        tc.community_min_win_rate_bps = v;
    }
    if let Some(v) = community_max_drawdown_bps {
        tc.community_max_drawdown_bps = v;
    }
    if let Some(v) = community_min_copiers {
        tc.community_min_copiers = v;
    }
    if let Some(v) = community_trader_fee_bps {
        tc.community_trader_fee_bps = v;
    }

    // Tier 2
    if let Some(v) = rising_min_trades {
        tc.rising_min_trades = v;
    }
    if let Some(v) = rising_min_volume_usd {
        tc.rising_min_volume_usd = v;
    }
    if let Some(v) = rising_min_track_record_days {
        tc.rising_min_track_record_days = v;
    }
    if let Some(v) = rising_min_win_rate_bps {
        tc.rising_min_win_rate_bps = v;
    }
    if let Some(v) = rising_max_drawdown_bps {
        tc.rising_max_drawdown_bps = v;
    }
    if let Some(v) = rising_min_aum_usd {
        tc.rising_min_aum_usd = v;
    }
    if let Some(v) = rising_min_copier_retention_bps {
        tc.rising_min_copier_retention_bps = v;
    }
    if let Some(v) = rising_trader_fee_bps {
        tc.rising_trader_fee_bps = v;
    }

    // Tier 3
    if let Some(v) = verified_min_trades {
        tc.verified_min_trades = v;
    }
    if let Some(v) = verified_min_volume_usd {
        tc.verified_min_volume_usd = v;
    }
    if let Some(v) = verified_min_track_record_days {
        tc.verified_min_track_record_days = v;
    }
    if let Some(v) = verified_min_win_rate_bps {
        tc.verified_min_win_rate_bps = v;
    }
    if let Some(v) = verified_max_drawdown_bps {
        tc.verified_max_drawdown_bps = v;
    }
    if let Some(v) = verified_min_aum_usd {
        tc.verified_min_aum_usd = v;
    }
    if let Some(v) = verified_min_copiers {
        tc.verified_min_copiers = v;
    }
    if let Some(v) = verified_trader_fee_bps {
        tc.verified_trader_fee_bps = v;
    }

    // Tier 4
    if let Some(v) = elite_min_volume_usd {
        tc.elite_min_volume_usd = v;
    }
    if let Some(v) = elite_min_aum_usd {
        tc.elite_min_aum_usd = v;
    }
    if let Some(v) = elite_min_track_record_days {
        tc.elite_min_track_record_days = v;
    }
    if let Some(v) = elite_max_drawdown_bps {
        tc.elite_max_drawdown_bps = v;
    }
    if let Some(v) = elite_min_copiers {
        tc.elite_min_copiers = v;
    }
    if let Some(v) = elite_trader_fee_bps {
        tc.elite_trader_fee_bps = v;
    }

    // Tier 5
    if let Some(v) = institutional_min_volume_usd {
        tc.institutional_min_volume_usd = v;
    }
    if let Some(v) = institutional_min_aum_usd {
        tc.institutional_min_aum_usd = v;
    }
    if let Some(v) = institutional_min_track_record_days {
        tc.institutional_min_track_record_days = v;
    }
    if let Some(v) = institutional_max_drawdown_bps {
        tc.institutional_max_drawdown_bps = v;
    }
    if let Some(v) = institutional_trader_fee_bps {
        tc.institutional_trader_fee_bps = v;
    }

    // Admin / authority transfer
    if let Some(v) = new_authority {
        tc.authority = v;
    }
    if let Some(v) = new_admin {
        tc.admin = v;
    }

    // ── Validate post-update invariants ───────────────────────────────────
    validate_tier_config(tc)?;

    tc.updated_at = clock.unix_timestamp;
    msg!("TierConfig updated by {}", ctx.accounts.authority.key());
    Ok(())
}

fn validate_tier_config(tc: &TierConfig) -> Result<()> {
    // Each tier's trader_fee_bps must be in (5000, 9999]
    let fees = [
        tc.community_trader_fee_bps,
        tc.rising_trader_fee_bps,
        tc.verified_trader_fee_bps,
        tc.elite_trader_fee_bps,
        tc.institutional_trader_fee_bps,
    ];
    for &bps in &fees {
        require!(bps > 5000 && bps <= 9999, VaultError::InvalidFeeConfig);
    }

    // Fee bps must be non-decreasing (higher tier = better split for trader)
    for window in fees.windows(2) {
        require!(window[1] >= window[0], VaultError::InvalidFeeConfig);
    }

    // Max drawdown must be non-increasing (higher tier = tighter cap)
    let drawdowns = [
        tc.community_max_drawdown_bps,
        tc.rising_max_drawdown_bps,
        tc.verified_max_drawdown_bps,
        tc.elite_max_drawdown_bps,
        tc.institutional_max_drawdown_bps,
    ];
    for window in drawdowns.windows(2) {
        require!(window[1] <= window[0], VaultError::InvalidRiskParams);
    }

    // Volume thresholds must be strictly increasing
    let vols = [
        tc.community_min_volume_usd,
        tc.rising_min_volume_usd,
        tc.verified_min_volume_usd,
        tc.elite_min_volume_usd,
        tc.institutional_min_volume_usd,
    ];
    for window in vols.windows(2) {
        require!(window[1] > window[0], VaultError::InvalidRiskParams);
    }

    Ok(())
}
