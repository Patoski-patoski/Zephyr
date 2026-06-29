// smart_contract/programs/zephyr/src/utils/tier_calc.rs
//
// M3: Tier calculation logic.
//
// calculate_trader_tier() is a pure function — reads TierConfig thresholds,
// master vault stats, and the verified_flags bitmask, then returns the highest
// tier the master qualifies for plus the corresponding trader_fee_bps.
//
// Called from:
//   • call_trade.rs — before each fee split is applied
//   • Backend TypeScript mirrors this logic for the analytics API
//
// Tier precedence: check highest tier first (5 → 1). Returns the first tier
// the master qualifies for, so masters always earn the BEST tier they've earned.

use crate::state::tier_config::{tier_index, verified_flags, TierConfig};

/// Result of a tier calculation.
#[derive(Clone, Debug, PartialEq)]
pub struct TierResult {
    /// Tier index: 0 = Unranked, 1–5 = tiers.
    pub tier: u8,
    /// Basis points the trader receives (e.g. 8500 = 85%).
    pub trader_fee_bps: u16,
    /// Basis points the platform receives (10000 - trader_fee_bps).
    pub platform_fee_bps: u16,
}

impl TierResult {
    fn new(tier: u8, trader_fee_bps: u16) -> Self {
        TierResult {
            tier,
            trader_fee_bps,
            platform_fee_bps: 10_000u16.saturating_sub(trader_fee_bps),
        }
    }
}

/// Evaluate the highest tier a master qualifies for.
///
/// All on-chain criteria are checked directly.
/// Off-chain criteria (verified_flags) are attested by the admin via
/// the set_verified_flags instruction before this function is called.
///
/// # Arguments
/// * `tc`                   — Loaded TierConfig PDA.
/// * `total_trades`         — Lifetime closed trade count from MasterExecutionVault.
/// * `total_volume_usd`     — Cumulative volume (USD scaled ×1e6) from MasterExecutionVault.total_volume.
/// * `rolling_aum_usd`      — Average rolling AUM (off-chain computed, stored in vault by backend).
/// * `days_active`          — Days since vault created_at (derived by backend, passed in).
/// * `win_rate_bps`         — Profitable trades / total trades × 10000 (backend-computed).
/// * `max_drawdown_bps`     — Max observed drawdown in bps since inception (backend-computed).
/// * `active_copiers`       — MasterExecutionVault.active_copier_count.
/// * `copier_retention_bps` — Backend-computed retention rate.
/// * `verified_flags`       — MasterExecutionVault.verified_flags bitmask (admin-attested).
pub fn calculate_trader_tier(
    tc: &TierConfig,
    total_trades: u32,
    total_volume_usd: u64,
    rolling_aum_usd: u64,
    days_active: u16,
    win_rate_bps: u16,
    max_drawdown_bps: u16,
    active_copiers: u32,
    copier_retention_bps: u16,
    vflags: u8,
) -> TierResult {
    // ── Tier 5: Institutional Alpha ───────────────────────────────────────────
    if total_volume_usd >= tc.institutional_min_volume_usd
        && rolling_aum_usd >= tc.institutional_min_aum_usd
        && days_active >= tc.institutional_min_track_record_days
        && max_drawdown_bps <= tc.institutional_max_drawdown_bps
        && (vflags & verified_flags::INSTITUTIONAL_ALPHA_REQUIRED)
            == verified_flags::INSTITUTIONAL_ALPHA_REQUIRED
    {
        return TierResult::new(
            tier_index::INSTITUTIONAL_ALPHA,
            tc.institutional_trader_fee_bps,
        );
    }

    // ── Tier 4: Elite Alpha ───────────────────────────────────────────────────
    if total_volume_usd >= tc.elite_min_volume_usd
        && rolling_aum_usd >= tc.elite_min_aum_usd
        && days_active >= tc.elite_min_track_record_days
        && max_drawdown_bps <= tc.elite_max_drawdown_bps
        && active_copiers >= tc.elite_min_copiers
        && (vflags & verified_flags::ELITE_ALPHA_REQUIRED) == verified_flags::ELITE_ALPHA_REQUIRED
    {
        return TierResult::new(tier_index::ELITE_ALPHA, tc.elite_trader_fee_bps);
    }

    // ── Tier 3: Verified Alpha ────────────────────────────────────────────────
    if total_trades >= tc.verified_min_trades
        && total_volume_usd >= tc.verified_min_volume_usd
        && days_active >= tc.verified_min_track_record_days
        && win_rate_bps >= tc.verified_min_win_rate_bps
        && max_drawdown_bps <= tc.verified_max_drawdown_bps
        && rolling_aum_usd >= tc.verified_min_aum_usd
        && active_copiers >= tc.verified_min_copiers
        && (vflags & verified_flags::VERIFIED_ALPHA_REQUIRED)
            == verified_flags::VERIFIED_ALPHA_REQUIRED
    {
        return TierResult::new(tier_index::VERIFIED_ALPHA, tc.verified_trader_fee_bps);
    }

    // ── Tier 2: Rising Trader ─────────────────────────────────────────────────
    if total_trades >= tc.rising_min_trades
        && total_volume_usd >= tc.rising_min_volume_usd
        && days_active >= tc.rising_min_track_record_days
        && win_rate_bps >= tc.rising_min_win_rate_bps
        && max_drawdown_bps <= tc.rising_max_drawdown_bps
        && rolling_aum_usd >= tc.rising_min_aum_usd
        && copier_retention_bps >= tc.rising_min_copier_retention_bps
    // Rising Trader: no verified_flags required
    {
        return TierResult::new(tier_index::RISING_TRADER, tc.rising_trader_fee_bps);
    }

    // ── Tier 1: Community Trader ──────────────────────────────────────────────
    if total_trades >= tc.community_min_trades
        && total_volume_usd >= tc.community_min_volume_usd
        && days_active >= tc.community_min_activity_days
        && win_rate_bps >= tc.community_min_win_rate_bps
        && max_drawdown_bps <= tc.community_max_drawdown_bps
        && active_copiers >= tc.community_min_copiers
    // Community Trader: no verified_flags required
    {
        return TierResult::new(tier_index::COMMUNITY_TRADER, tc.community_trader_fee_bps);
    }

    // Unranked — no tier qualified for
    TierResult::new(tier_index::UNRANKED, tc.community_trader_fee_bps)
}

// ─────────────────────────────────────────────────────────────────────────────
//  Tier transition logic
//
//  Upgrades:   immediate — apply new tier and fee on the current trade.
//  Downgrades: staged    — write pending_downgrade_tier, keep current fee split
//                          until admin calls approve_tier_downgrade.
// ─────────────────────────────────────────────────────────────────────────────

pub enum TierTransition {
    /// No change — master stays at current tier.
    NoChange,
    /// Upgrade — caller must write new_tier to current_tier.
    Upgrade { new_tier: u8 },
    /// Downgrade detected — caller must write new_tier to pending_downgrade_tier.
    /// Current tier and fee split remain unchanged until admin approves.
    DowngradeStaged { pending_tier: u8 },
}

/// Decide what transition to apply given current vault state and the freshly
/// calculated tier result.
///
/// # Arguments
/// * `current_tier`          — vault.current_tier
/// * `pending_downgrade_tier` — vault.pending_downgrade_tier (0 = none)
/// * `calculated_tier`       — result.tier from calculate_trader_tier()
pub fn resolve_tier_transition(
    current_tier: u8,
    pending_downgrade_tier: u8,
    calculated_tier: u8,
) -> TierTransition {
    if calculated_tier > current_tier {
        // Upgrade: apply immediately, clear any stale staged downgrade.
        TierTransition::Upgrade {
            new_tier: calculated_tier,
        }
    } else if calculated_tier < current_tier {
        // Downgrade: only stage if this is a new (lower) pending or none is staged.
        let should_stage = pending_downgrade_tier == 0 || calculated_tier < pending_downgrade_tier;
        if should_stage {
            TierTransition::DowngradeStaged {
                pending_tier: calculated_tier,
            }
        } else {
            TierTransition::NoChange
        }
    } else {
        TierTransition::NoChange
    }
}

// ─────────────────────────────────────────────────────────────────────────────
//  Unit Tests
// ─────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::tier_config::{verified_flags, TierConfig};

    fn canonical_tier_config() -> TierConfig {
        TierConfig {
            community_min_trades: 20,
            community_min_volume_usd: 50_000_000_000,
            community_min_activity_days: 30,
            community_min_win_rate_bps: 5000,
            community_max_drawdown_bps: 3500,
            community_min_copiers: 1,
            community_trader_fee_bps: 8000,

            rising_min_trades: 100,
            rising_min_volume_usd: 300_000_000_000,
            rising_min_track_record_days: 60,
            rising_min_win_rate_bps: 5500,
            rising_max_drawdown_bps: 2500,
            rising_min_aum_usd: 50_000_000_000,
            rising_min_copier_retention_bps: 6000,
            rising_trader_fee_bps: 8500,

            verified_min_trades: 250,
            verified_min_volume_usd: 1_000_000_000_000,
            verified_min_track_record_days: 90,
            verified_min_win_rate_bps: 5800,
            verified_max_drawdown_bps: 2000,
            verified_min_aum_usd: 250_000_000_000,
            verified_min_copiers: 20,
            verified_trader_fee_bps: 9000,

            elite_min_volume_usd: 3_000_000_000_000,
            elite_min_aum_usd: 750_000_000_000,
            elite_min_track_record_days: 120,
            elite_max_drawdown_bps: 1800,
            elite_min_copiers: 50,
            elite_trader_fee_bps: 9250,

            institutional_min_volume_usd: 5_000_000_000_000,
            institutional_min_aum_usd: 1_000_000_000_000,
            institutional_min_track_record_days: 180,
            institutional_max_drawdown_bps: 1500,
            institutional_trader_fee_bps: 9500,

            admin: anchor_lang::prelude::Pubkey::default(),
            authority: anchor_lang::prelude::Pubkey::default(),
            updated_at: 0,
            bump: 255,
        }
    }

    #[test]
    fn new_master_is_unranked() {
        let tc = canonical_tier_config();
        let result = calculate_trader_tier(&tc, 0, 0, 0, 0, 0, 9999, 0, 0, 0);
        assert_eq!(result.tier, tier_index::UNRANKED);
    }

    #[test]
    fn community_at_exact_thresholds() {
        let tc = canonical_tier_config();
        let result = calculate_trader_tier(&tc, 20, 50_000_000_000, 0, 30, 5000, 3500, 1, 0, 0);
        assert_eq!(result.tier, tier_index::COMMUNITY_TRADER);
        assert_eq!(result.trader_fee_bps, 8000);
        assert_eq!(result.platform_fee_bps, 2000);
    }

    #[test]
    fn community_fails_one_trade_short() {
        let tc = canonical_tier_config();
        let result = calculate_trader_tier(&tc, 19, 50_000_000_000, 0, 30, 5000, 3500, 1, 0, 0);
        assert_eq!(result.tier, tier_index::UNRANKED);
    }

    #[test]
    fn community_fails_drawdown_exceeded() {
        let tc = canonical_tier_config();
        // max_drawdown_bps = 3501 > threshold 3500
        let result = calculate_trader_tier(&tc, 20, 50_000_000_000, 0, 30, 5000, 3501, 1, 0, 0);
        assert_eq!(result.tier, tier_index::UNRANKED);
    }

    #[test]
    fn rising_trader_tier() {
        let tc = canonical_tier_config();
        let result = calculate_trader_tier(
            &tc,
            100,
            300_000_000_000,
            50_000_000_000,
            60,
            5500,
            2500,
            5,
            6000,
            0,
        );
        assert_eq!(result.tier, tier_index::RISING_TRADER);
        assert_eq!(result.trader_fee_bps, 8500);
        assert_eq!(result.platform_fee_bps, 1500);
    }

    #[test]
    fn verified_alpha_requires_flag() {
        let tc = canonical_tier_config();
        // All on-chain criteria met but flag not set → should cap at Rising
        let no_flag = calculate_trader_tier(
            &tc,
            250,
            1_000_000_000_000,
            250_000_000_000,
            90,
            5800,
            2000,
            20,
            6000,
            0,
        );
        assert_eq!(
            no_flag.tier,
            tier_index::RISING_TRADER,
            "should cap at Rising without flag"
        );

        // With flag set → Verified Alpha
        let with_flag = calculate_trader_tier(
            &tc,
            250,
            1_000_000_000_000,
            250_000_000_000,
            90,
            5800,
            2000,
            20,
            6000,
            verified_flags::VERIFIED_ALPHA_REQUIRED,
        );
        assert_eq!(with_flag.tier, tier_index::VERIFIED_ALPHA);
        assert_eq!(with_flag.trader_fee_bps, 9000);
    }

    #[test]
    fn elite_alpha_requires_both_flags() {
        let tc = canonical_tier_config();
        // Only RISK_ADJ flag → caps at Verified
        let partial = calculate_trader_tier(
            &tc,
            300,
            3_000_000_000_000,
            750_000_000_000,
            120,
            6000,
            1800,
            50,
            7000,
            verified_flags::RISK_ADJUSTED_RETURN_POSITIVE,
        );
        assert_eq!(
            partial.tier,
            tier_index::VERIFIED_ALPHA,
            "partial flags → cap at Verified"
        );

        // Both flags → Elite
        let full = calculate_trader_tier(
            &tc,
            300,
            3_000_000_000_000,
            750_000_000_000,
            120,
            6000,
            1800,
            50,
            7000,
            verified_flags::ELITE_ALPHA_REQUIRED,
        );
        assert_eq!(full.tier, tier_index::ELITE_ALPHA);
        assert_eq!(full.trader_fee_bps, 9250);
        assert_eq!(full.platform_fee_bps, 750);
    }

    #[test]
    fn institutional_alpha_all_flags() {
        let tc = canonical_tier_config();
        let result = calculate_trader_tier(
            &tc,
            500,
            5_000_000_000_000,
            1_000_000_000_000,
            180,
            6500,
            1500,
            100,
            8000,
            verified_flags::INSTITUTIONAL_ALPHA_REQUIRED,
        );
        assert_eq!(result.tier, tier_index::INSTITUTIONAL_ALPHA);
        assert_eq!(result.trader_fee_bps, 9500);
        assert_eq!(result.platform_fee_bps, 500);
    }

    #[test]
    fn fee_splits_always_sum_to_10000() {
        let tc = canonical_tier_config();
        for flags in [0u8, 0b01, 0b11, 0b0111, 0b1111] {
            let r = calculate_trader_tier(
                &tc,
                500,
                5_000_000_000_000,
                1_000_000_000_000,
                181,
                6500,
                1500,
                100,
                8000,
                flags,
            );
            assert_eq!(
                r.trader_fee_bps + r.platform_fee_bps,
                10_000,
                "fee split must sum to 10000 (tier={})",
                r.tier
            );
        }
    }

    #[test]
    fn upgrade_transition() {
        assert!(matches!(
            resolve_tier_transition(1, 0, 2),
            TierTransition::Upgrade { new_tier: 2 }
        ));
    }

    #[test]
    fn downgrade_is_staged_not_immediate() {
        assert!(matches!(
            resolve_tier_transition(3, 0, 2),
            TierTransition::DowngradeStaged { pending_tier: 2 }
        ));
    }

    #[test]
    fn no_change_when_same_tier() {
        assert!(matches!(
            resolve_tier_transition(2, 0, 2),
            TierTransition::NoChange
        ));
    }
}
