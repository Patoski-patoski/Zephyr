// smart_contract/programs/zephyr/src/state/governance_config.rs
//
// M4: Root governance layer for Zephyr.
//
// GovernanceConfig sits above all other Config PDAs. It controls:
//   • Who has the primary authority to update any protocol Config PDA
//   • An emergency kill switch (emergency_pause_enabled) that blocks
//     all new vault operations in a crisis scenario
//   • A timelocked authority-transfer mechanism so that the founder
//     can safely hand off control to a multisig or DAO without a rug
//
// Deployment order:
//   1. initialize_governance_config  ← first instruction on any fresh deploy
//   2. initialize_config
//   3. initialize_risk_config
//   4. initialize_tier_config
//   5. Vaults / user ops
//
// Migration path:
//   Founder wallet → 3-of-5 multisig → Realms/SPL-Gov DAO

use anchor_lang::prelude::*;

/// Protocol-wide governance configuration
/// PDA seed: b"governance_config" (singleton)
#[account]
#[derive(InitSpace)]
pub struct GovernanceConfig {
    // Authority

    /// Primary authority - can update all Config PDAs and this config.
    pub primary_authority: Pubkey,

    /// Emergency admin - restricted role; may ONLY toggle emergency_pause_enabled
    /// Should be a hardware-wallet key seperate from primary_authority
    pub emergency_admin: Pubkey,

    // - Emergency Kill Swich
    /// When true every new vault operation (trade, deposit, vault init) is
    /// blocked protocol-wide.
    ///
    /// Distinct from `RiskConfig.global_pause` which only blocks copy-trade
    /// opens — this blocks everything including deposits and new vaults.
    ///
    /// Withdrawals, stop-loss triggers, and profit-take triggers are NOT
    /// blocked so that users can always exit their positions.
    pub emergency_pause_enabled: bool,

    // Timelock

    /// minimum delay (seconds) that must elapse between `transfer_authority`
    /// being called and `accept_authority` being accepted by the new owner.
    /// 
    /// example values:
    /// 0 - no timelock (devnet / test only)
    /// 86_400 - 24 hours
    /// 172_800 - 48 hours (recommended minimum for mainnet)
    /// 604_800 - 7 days (DAO governance)
    pub timelock_seconds: i64,

    /// The proposed new primary_authority
    /// `PubKey::default()` means no transfer is currently pending.
    /// Set by `transfer_authority`; cleared by `accept_authority` or
    /// `cancel_authority_transfer`.
    pub pending_authority: Pubkey,

    /// Unix timestamp after which `accept_authority` becomes callable.
    /// Zero when no transfer is pending
    pub authority_change_after: i64,

    // Upgrade Authority

    /// Stored for transparency - the actual enforcement is by Solana's BPF
    /// loader (not this program). Should always match the upgrade authority
    /// returned by `solana program show <PROGRAM_ID>`.
    pub upgrade_authority: Pubkey,

    // Future DAO

    /// Minimum token-weighted votes required to pass a governance proposal.
    /// Zero = DAO governance not yet active; authority model is used instead.
    pub min_proposal_threshold: u64,

    // Metadata

    /// Unix timestamp of last update (any field).
    pub updated_at: i64,

    /// PDA bump seed.
    pub bump: u8

}

impl GovernanceConfig {
    pub const SEED: &'static [u8] = b"governance_config";

    /// Returns `true` when a valid pending authority transfer exists
    pub fn has_pending_transfer(&self) -> bool {
        self.pending_authority != Pubkey::default() && self.authority_change_after > 0
    }
}

// Unit test

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_seed() {
        assert_eq!(GovernanceConfig::SEED, b"governance_config");
    }

    #[test]
    fn test_has_pending_transfer_false_when_default() {
        let gc = GovernanceConfig {
            primary_authority: Pubkey::default(),
            emergency_admin: Pubkey::default(),
            emergency_pause_enabled: false,
            timelock_seconds: 0,
            pending_authority: Pubkey::default(),
            authority_change_after: 0,
            upgrade_authority: Pubkey::default(),
            min_proposal_threshold: 0,
            updated_at: 0,
            bump: 255,
        };
        assert!(!gc.has_pending_transfer());
    }

    #[test]
    fn test_has_pending_transfer_true_when_set() {
        let gc = GovernanceConfig {
            primary_authority: Pubkey::default(),
            emergency_admin: Pubkey::default(),
            emergency_pause_enabled: false,
            timelock_seconds: 86_400,
            pending_authority: Pubkey::new_unique(),
            authority_change_after: 9_999_999_999,
            upgrade_authority: Pubkey::default(),
            min_proposal_threshold: 0,
            updated_at: 0,
            bump: 254,
        };
        assert!(gc.has_pending_transfer());
    }

}
