// smart_contract/programs/zephyr/src/instructions/initialize_tier_config.rs
//
// M3: Creates the singleton TierConfig PDA with canonical default values.
// Follows the exact same pattern as initialize_risk_config.rs.
// Can only be called once (Anchor's `init` constraint enforces this).
// The payer becomes the initial authority.

use crate::state::tier_config::TierConfig;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct InitializeTierConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + TierConfig::INIT_SPACE,
        seeds = [TierConfig::SEED],
        bump
    )]
    pub tier_config: Account<'info, TierConfig>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<InitializeTierConfig>, admin: Pubkey) -> Result<()> {
    let tc: &mut Account<'_, TierConfig> = &mut ctx.accounts.tier_config;
    let clock = Clock::get()?;

    // ── Tier 1: Community Trader (80/20) ──────────────────────────────────
    tc.community_min_trades = 20;
    tc.community_min_volume_usd = 50_000_000_000; // $50k (volume stored ×1e6)
    tc.community_min_activity_days = 30;
    tc.community_min_win_rate_bps = 5000; // 50%
    tc.community_max_drawdown_bps = 3500; // 35%
    tc.community_min_copiers = 1;
    tc.community_trader_fee_bps = 8000; // 80%

    // ── Tier 2: Rising Trader (85/15) ─────────────────────────────────────
    tc.rising_min_trades = 100;
    tc.rising_min_volume_usd = 300_000_000_000; // $300k
    tc.rising_min_track_record_days = 60;
    tc.rising_min_win_rate_bps = 5500; // 55%
    tc.rising_max_drawdown_bps = 2500; // 25%
    tc.rising_min_aum_usd = 50_000_000_000; // $50k AUM
    tc.rising_min_copier_retention_bps = 6000; // 60%
    tc.rising_trader_fee_bps = 8500; // 85%

    // ── Tier 3: Verified Alpha (90/10) ────────────────────────────────────
    tc.verified_min_trades = 250;
    tc.verified_min_volume_usd = 1_000_000_000_000; // $1M
    tc.verified_min_track_record_days = 90;
    tc.verified_min_win_rate_bps = 5800; // 58%
    tc.verified_max_drawdown_bps = 2000; // 20%
    tc.verified_min_aum_usd = 250_000_000_000; // $250k AUM
    tc.verified_min_copiers = 20;
    tc.verified_trader_fee_bps = 9000; // 90%

    // ── Tier 4: Elite Alpha (92.5/7.5) ───────────────────────────────────
    tc.elite_min_volume_usd = 3_000_000_000_000; // $3M
    tc.elite_min_aum_usd = 750_000_000_000; // $750k
    tc.elite_min_track_record_days = 120;
    tc.elite_max_drawdown_bps = 1800; // 18%
    tc.elite_min_copiers = 50;
    tc.elite_trader_fee_bps = 9250; // 92.5%

    // ── Tier 5: Institutional Alpha (95/5) ───────────────────────────────
    tc.institutional_min_volume_usd = 5_000_000_000_000; // $5M
    tc.institutional_min_aum_usd = 1_000_000_000_000; // $1M
    tc.institutional_min_track_record_days = 180;
    tc.institutional_max_drawdown_bps = 1500; // 15%
    tc.institutional_trader_fee_bps = 9500; // 95%

    // ── Administration ────────────────────────────────────────────────────
    tc.authority = ctx.accounts.authority.key();
    tc.admin = admin;
    tc.updated_at = clock.unix_timestamp;
    tc.bump = ctx.bumps.tier_config;

    msg!(
        "TierConfig initialized. Authority: {}. Admin: {}.",
        tc.authority,
        tc.admin
    );
    msg!(
        "Tier splits: Community({}bps) Rising({}bps) Verified({}bps) Elite({}bps) Institutional({}bps)",
        tc.community_trader_fee_bps,
        tc.rising_trader_fee_bps,
        tc.verified_trader_fee_bps,
        tc.elite_trader_fee_bps,
        tc.institutional_trader_fee_bps,
    );

    Ok(())
}
