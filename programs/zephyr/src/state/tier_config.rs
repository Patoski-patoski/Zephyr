// smart_contract/programs/zephyr/src/state/tier_config.rs
//
// Protocol-level tier configuration PDA.
// Singleton account owned by the protocol admin.
// Stores all 5-tier thresholds and per-tier revenue splits.
//
// Architecture principle: "Rules in code, numbers in Config PDAs"
// Follows the exact same pattern as RiskConfig.
//
// Seed: b"tier_config"


use anchor_lang::prelude::*;

/// Bitmask flags used in `MasterExecutionVault.verified_flags`.
/// These represents criteria that CANNOT be verified on-chain and must be 
/// attested by a trusted admin before the smart contract honours them.
/// 
/// Bit 0 — IDENTITY_VERIFIED             : KYC / legal entity confirmed (Institutional)
/// Bit 1 — RISK_ADJUSTED_RETURN_POSITIVE : Off-chain Sharpe / Calmer positive  (Verified+)
/// Bit 2 — COPIER_PNL_NET_POSITIVE       : Monthly copier PnL net positive (Elite+)
/// Bit 3 — GOVERNANCE_APPROVED           : Full manual governance review passed (Institutional)

pub mod verified_flags {
    pub const IDENTITY_VERIFIED: u8              = 1 << 0;   //0b0000_0001
    pub const RISK_ADJUSTED_RETURN_POSITIVE: u8  = 1 << 1;   //0b0000_0010
    pub const COPIER_PNL_NET_POSITIVE: u8        = 1 << 2;   //0b0000_0100
    pub const GOVERNANCE_APPROVED: u8            = 1 << 3;   //0b0000_1000

    /// Flags required to qualify for Verified Alpha (Tier 3+).
    pub const VERIFIED_ALPHA_REQUIRED: u8 = RISK_ADJUSTED_RETURN_POSITIVE;

    /// Flags required to qualify for Elite Alpha (Tier 4+).
    pub const ELITE_ALPHA_REQUIRED: u8 = RISK_ADJUSTED_RETURN_POSITIVE | COPIER_PNL_NET_POSITIVE;

    /// Flags required to qualify for Institutional Alpha (Tier 5).
    pub const INSTITUTIONAL_ALPHA_REQUIRED: u8 = IDENTITY_VERIFIED
        | RISK_ADJUSTED_RETURN_POSITIVE
        | COPIER_PNL_NET_POSITIVE
        | GOVERNANCE_APPROVED;
}

/// Tier indices returned by `calculate_trader_tier()`.
pub mod tier_index {
    pub const UNRANKED: u8 = 0;
    pub const COMMUNITY_TRADER: u8 = 1;
    pub const RISING_TRADER: u8 = 2;
    pub const VERIFIED_ALPHA: u8 = 3;
    pub const ELITE_ALPHA: u8 = 4;
    pub const INSTITUTIONAL_ALPHA: u8 = 5;
}


/// Protocol-wide tier configuration.
/// PDA seed: b"tier_config"
#[account]
#[derive(InitSpace)]
pub struct TierConfig {
    // ── Tier 1: Community Trader (80% trader / 20% platform) ─────────────────
    pub community_min_trades: u32,           // 20 closed trades minimum
    pub community_min_volume_usd: u64,       // $50,000 cumulative volume (lamports equivalent)
    pub community_min_activity_days: u16,    // 30-day minimum activity window
    pub community_min_win_rate_bps: u16,     // 5000 (≥ 50%)
    pub community_max_drawdown_bps: u16,     // 3500 (≤ 35%)
    pub community_min_copiers: u32,          // 1 active copier
    pub community_trader_fee_bps: u16,       // 8000 (80% to trader)
    
    // ── Tier 2: Rising Trader (85% trader / 15% platform) ────────────────────
    pub rising_min_trades: u32,               // 100 closed trades
    pub rising_min_volume_usd: u64,           // $300,000 cumulative volume
    pub rising_min_track_record_days: u16,    // 60-day verified track record
    pub rising_min_win_rate_bps: u16,         // 5000 (≥ 50%)
    pub rising_max_drawdown_bps: u16,         // 3500 (≤ 35%)
    pub rising_min_aum_usd: u64,              // $50,000 average rolling AUM
    pub rising_min_copier_retention_bps: u16, // 6000 (≥ 60% retention)
    pub rising_trader_fee_bps: u16,           // 8500 (85% to trader)

    // ── Tier 3: Verified Alpha (90% trader / 10% platform) ───────────────────
    pub verified_min_trades: u32,               // 250 closed trades
    pub verified_min_volume_usd: u64,           // $1,000,000 cumulative volume
    pub verified_min_track_record_days: u16,    // 90-day perfromance history
    pub verified_min_win_rate_bps: u16,         // 5800 (≥ 58%)
    pub verified_max_drawdown_bps: u16,         // 3500 (≤ 20%)
    pub verified_min_aum_usd: u64,              // $250,000 average rolling AUM
    pub verified_min_copiers: u32,              // 20 active copiers
    pub verified_trader_fee_bps: u16,           // 9000 (90% to trader)
    // Off-chain: RISK_ADJUSTED_RETURN_POSITIVE flag required

    // ── Tier 4: Elite Alpha (92.5% trader / 7.5% platform) ───────────────────
    pub elite_min_volume_usd: u64,           // $3,000,000 cumulative volume
    pub elite_min_aum_usd: u64,              // $750,000 sustained AUM
    pub elite_min_track_record_days: u16,    // 120-day performance record
    pub elite_max_drawdown_bps: u16,         // 1800 (≤ 18%)
    pub elite_min_copiers: u32,              // 50 active copiers
    pub elite_trader_fee_bps: u16,           // 9250 (92.5% to trader)
    // Off-chain: RISK_ADJUSTED_RETURN_POSITIVE + COPIER_PNL_NET_POSITIVE flag required

    // ── Tier 5: Institutional Alpha (95% trader / 5% platform) ───────────────
    pub institutional_min_volume_usd: u64,   // $5,000,000 cumulative volume
    pub institutional_min_aum_usd: u64,       // $1,000,000 sustained AUM
    pub institutional_min_track_record_days: u16, // 180-day performance record
    pub institutional_max_drawdown_bps: u16,  // 1500 (≤ 15%)
    pub institutional_trader_fee_bps: u16,    // 9500 (95% to trader)
    // Off-chain: ALL 4 verified_flags required (see INSTITUTIONAL_REQUIRED)

    // ── Administration ────────────────────────────────────────────────────────
    /// Protocol admin — only this key may call update_tier_config or
    /// set_verified_flags / approve_tier_downgrade.
    pub admin: Pubkey,

    /// Who can update tier thresholds (update_tier_config).
    pub authority: Pubkey,

    /// Unix timestamp of last update.
    pub updated_at: i64,

    /// PDA bump seed.
    pub bump: u8,
}


impl TierConfig {
    pub const SEED: &'static [u8] = b"tier_config";

    /// Look up trader_fee_bps for a given tier index.
    /// Returns the Community rate as a safe fallback for unknown indices.
    pub fn trader_fee_bps_for_tier(&self, tier: u8) -> u16 {
        match tier {
            1 => self.community_trader_fee_bps,
            2 => self.rising_trader_fee_bps,
            3 => self.verified_trader_fee_bps,
            4 => self.elite_trader_fee_bps,
            5 => self.institutional_trader_fee_bps,
            _ => self.community_trader_fee_bps, // Unranked: use Community rate
        }
    }
}
