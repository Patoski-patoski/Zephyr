// smart_contract/programs/zephyr/src/lib.rs

#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
use anchor_lang::program;
// Zephyr Program - M4 Governance Update
declare_id!("ZEPHafbzipEd2vkoXTGerce6h6qfQLRB17apsZ7P5tk");

pub mod errors;
pub mod instructions;
pub mod state;
pub mod utils;

use instructions::mirror_trade::MirrorTradeParams;
use instructions::*;
use state::RiskParams;

#[program]
#[allow(clippy::too_many_arguments)]
pub mod zephyr {
    use super::*;

    // ── Vault Initialization ──────────────────────────────────────────────────

    /// Initialize a Master Execution Vault for a master trader.
    /// This is the ONLY way masters can execute copy-triggering trades.
    pub fn initialize_master_vault(
        ctx: Context<InitializeMasterVault>,
        success_fee_percent: u16,
        volume_fee_percent: u16,
        take_profit_trigger_bps: u16,
        take_profit_sell_bps: u16,
    ) -> Result<()> {
        instructions::initialize_master_vault::handler(
            ctx,
            success_fee_percent,
            volume_fee_percent,
            take_profit_trigger_bps,
            take_profit_sell_bps,
        )
    }

    pub fn initialize_master_trade(ctx: Context<InitializeMasterTrade>) -> Result<()> {
        instructions::initialize_master_trade::handler(ctx)
    }

    pub fn wrap_vault_sol(ctx: Context<WrapVaultSol>, amount: u64) -> Result<()> {
        instructions::wrap_vault_sol::handler(ctx, amount)
    }

    /// Close the vault's empty wSOL ATA to reclaim rent (0.002 SOL).
    pub fn close_vault_wsol_ata(ctx: Context<CloseVaultWsolAta>) -> Result<()> {
        instructions::close_vault_wsol_ata::handler(ctx)
    }

    /// Burn all wSOL tokens in the vault's wSOL ATA and close it,
    /// releasing native SOL back to the vault PDA for withdrawal.
    pub fn unwrap_vault_sol(ctx: Context<UnwrapVaultSol>) -> Result<()> {
        instructions::unwrap_vault_sol::handler(ctx)
    }

    /// Initialize program config.
    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        platform_fee_bps: u16,
        trader_fee_bps: u16,
        max_success_fee_bps: u16,
        max_volume_fee_bps: u16,
        min_volume_fee_bps: u16,
        fee_wallet: Pubkey,
        admin: Pubkey,
        atomic_threshold: u16,
        slot_grace_window: u8,
        protocol_version: u8,
        trusted_executor: Pubkey,
    ) -> Result<()> {
        instructions::initialize_config::handler(
            ctx,
            platform_fee_bps,
            trader_fee_bps,
            max_success_fee_bps,
            max_volume_fee_bps,
            min_volume_fee_bps,
            fee_wallet,
            admin,
            atomic_threshold,
            slot_grace_window,
            protocol_version,
            trusted_executor,
        )
    }

    pub fn update_config(
        ctx: Context<UpdateConfig>,
        platform_fee_bps: Option<u16>,
        trader_fee_bps: Option<u16>,
        max_success_fee_bps: Option<u16>,
        max_volume_fee_bps: Option<u16>,
        min_volume_fee_bps: Option<u16>,
        fee_wallet: Option<Pubkey>,
        new_authority: Option<Pubkey>,
        admin: Option<Pubkey>,
        atomic_threshold: Option<u16>,
        slot_grace_window: Option<u8>,
        protocol_version: Option<u8>,
        trusted_executor: Option<Pubkey>,
    ) -> Result<()> {
        instructions::update_config::handler(
            ctx,
            platform_fee_bps,
            trader_fee_bps,
            max_success_fee_bps,
            max_volume_fee_bps,
            min_volume_fee_bps,
            fee_wallet,
            new_authority,
            admin,
            atomic_threshold,
            slot_grace_window,
            protocol_version,
            trusted_executor,
        )
    }

    /// Update the fee wallet address.
    /// Enables migration: simple wallet -> multisig -> DAO.
    pub fn update_fee_wallet(ctx: Context<UpdateFeeWallet>) -> Result<()> {
        instructions::update_fee_wallet::handler(ctx)
    }

    /// Initialize copier vault linked to a Master Execution Vault.
    pub fn initialize_copier_vault(
        ctx: Context<InitializeCopierVault>,
        risk_params: RiskParams,
        stop_loss_trigger_bps: u16,
        stop_loss_sell_bps: u16,
        daily_loss_limit_bps: u16,
    ) -> Result<()> {
        instructions::initialize_copier_vault::handler(
            ctx,
            risk_params,
            stop_loss_trigger_bps,
            stop_loss_sell_bps,
            daily_loss_limit_bps,
        )
    }

    pub fn pause_master_vault(ctx: Context<MasterStatusUpdate>) -> Result<()> {
        crate::instructions::master_status::pause_handler(ctx)
    }

    pub fn resume_master_vault(ctx: Context<MasterStatusUpdate>) -> Result<()> {
        crate::instructions::master_status::resume_handler(ctx)
    }

    pub fn pause_copier_vault(ctx: Context<CopierStatusUpdate>) -> Result<()> {
        crate::instructions::copier_status::pause_handler(ctx)
    }

    pub fn resume_copier_vault(ctx: Context<CopierStatusUpdate>) -> Result<()> {
        crate::instructions::copier_status::resume_handler(ctx)
    }

    /// Master trader calls a trade through their Master Execution Vault.
    /// This is the ONLY way to execute trades that copiers will mirror.
    pub fn call_trade<'info>(
        ctx: Context<'_, '_, '_, 'info, CallTrade<'info>>,
        trade_params: TradeParams,
    ) -> Result<()> {
        instructions::call_trade::handler(ctx, trade_params)
    }

    /// Deposit funds into copier vault.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        instructions::deposit::handler(ctx, amount)
    }

    /// Withdraw SOL from copier vault.
    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        instructions::withdraw::handler(ctx, amount)
    }

    /// Deposit capital into master vault.
    pub fn deposit_master(ctx: Context<DepositMaster>, amount: u64) -> Result<()> {
        instructions::deposit_master::handler(ctx, amount)
    }

    /// Withdraw capital from master vault.
    pub fn withdraw_master(ctx: Context<WithdrawMaster>, amount: u64) -> Result<()> {
        instructions::withdraw_master::handler(ctx, amount)
    }

    /// Claim/withdraw SOL from master vault.
    pub fn claim_fees(ctx: Context<ClaimFees>, amount: u64) -> Result<()> {
        instructions::claim_fees::handler(ctx, amount)
    }

    /// Close copier vault and decrement master's active_copier_count.
    pub fn close_copier_vault(ctx: Context<CloseCopierVault>) -> Result<()> {
        instructions::close_copier_vault::handler(ctx)
    }

    /// Close Master Execution Vault and reclaim SOL (must have zero active copiers).
    pub fn close_master_vault(ctx: Context<CloseMasterVault>) -> Result<()> {
        instructions::close_master_vault::handler(ctx)
    }

    /// One-time migration: grow the Config PDA to fit new fields (e.g. min_volume_fee_bps).
    /// Authority-only. Idempotent — no-op if already at target size.
    pub fn migrate_config(ctx: Context<MigrateConfig>) -> Result<()> {
        instructions::migrate_config::handler(ctx)
    }

    /// One-time migration: grow an existing master vault's `active_positions`
    /// ledger from 1 slot to 4 slots in place. Preserves the vault's state
    /// (master_wallet, position_counter, active_copier_count, all ATAs and
    /// token balances). Idempotent — emits a migration event either way.
    pub fn migrate_master_vault(ctx: Context<MigrateMasterVault>) -> Result<()> {
        instructions::migrate_master_vault::handler(ctx)
    }

    /// Sweep SPL tokens from a master vault's ATAs back to the master's
    /// personal wallet. Master-only. Use to recover stranded tokens that
    /// the protocol's normal SELL flow can't reach (e.g. tokens in a
    /// position that was manually closed off-protocol).
    ///
    /// `mints` is the list of token mints to recover. For each mint, two
    /// remaining accounts must be supplied in order: the vault's ATA
    /// (derived) and the master's ATA (must be pre-created).
    pub fn recover_vault_tokens<'info>(
        ctx: Context<'_, '_, '_, 'info, RecoverVaultTokens<'info>>,
        mints: Vec<Pubkey>,
    ) -> Result<()> {
        instructions::recover_vault_tokens::handler(ctx, mints)
    }

    /// Last-resort recovery: force-close a master vault whose on-chain
    /// data is unreadable (e.g. the OLD/NEW struct mismatch from a
    /// `migrate_master_vault` that left the account at the new size but
    /// with byte layouts that Anchor can't deserialize). Bypasses the
    /// normal deserialization check by reading the `master_wallet` field
    /// at a known offset, then realloc-to-0 + drain-lamports + assign
    /// back to the System Program. After this, the master can call
    /// `initialize_master_vault` again at the same PDA and get a clean
    /// vault at the same address.
    pub fn force_close_master_vault(ctx: Context<ForceCloseMasterVault>) -> Result<()> {
        instructions::force_close_master_vault::handler(ctx)
    }

    /// Force-close a copier vault when its on-chain data cannot be deserialized
    /// by Anchor (migration/layout mismatch). Owner-only. Reclaims lamports and
    /// leaves the PDA zero-sized and system-owned so the copier can recreate it.
    pub fn force_close_copier_vault(ctx: Context<ForceCloseCopierVault>) -> Result<()> {
        instructions::force_close_copier_vault::handler(ctx)
    }

    /// Week 7: Initialize RiskConfig PDA (protocol-level risk caps).
    pub fn initialize_risk_config(
        ctx: Context<InitializeRiskConfig>,
        max_drawdown_cap_pct: u8,
        max_trade_size_cap_pct: u8,
        max_daily_loss_bps_cap: u16,
        max_stop_loss_bps_cap: u16,
        min_stop_loss_pct: u8,
        min_vault_deposit_lamports: u64,
        admin: Pubkey,
    ) -> Result<()> {
        instructions::initialize_risk_config::handler(
            ctx,
            max_drawdown_cap_pct,
            max_trade_size_cap_pct,
            max_daily_loss_bps_cap,
            max_stop_loss_bps_cap,
            min_stop_loss_pct,
            min_vault_deposit_lamports,
            admin,
        )
    }

    /// Week 7: Update RiskConfig (authority-only).
    pub fn update_risk_config(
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
        instructions::update_risk_config::handler(
            ctx,
            max_drawdown_cap_pct,
            max_trade_size_cap_pct,
            max_daily_loss_bps_cap,
            max_stop_loss_bps_cap,
            min_stop_loss_pct,
            min_vault_deposit_lamports,
            emergency_risk_override,
            global_pause,
            new_authority,
            new_admin,
        )
    }

    /// Week 7: Update vault-level risk parameters (copier-only).
    pub fn update_risk_params(
        ctx: Context<UpdateRiskParams>,
        new_risk_params: Option<RiskParams>,
        new_stop_loss_trigger_bps: Option<u16>,
        new_stop_loss_sell_bps: Option<u16>,
        new_daily_loss_limit_bps: Option<u16>,
    ) -> Result<()> {
        instructions::update_risk_params::handler(
            ctx,
            new_risk_params,
            new_stop_loss_trigger_bps,
            new_stop_loss_sell_bps,
            new_daily_loss_limit_bps,
        )
    }

    /// Week 7: Emergency override (admin-only) - toggle emergency_risk_override flag.
    pub fn emergency_override(ctx: Context<EmergencyOverride>, enable: bool) -> Result<()> {
        instructions::emergency_override::handler(ctx, enable)
    }

    /// Mirror a master vault trade — called by the indexer service.
    pub fn mirror_trade(ctx: Context<MirrorTrade>, params: MirrorTradeParams) -> Result<()> {
        instructions::mirror_trade::handler(ctx, params)
    }

    /// Week 6: Trigger automated profit-taking for a master vault position.
    pub fn trigger_profit_take(
        ctx: Context<TriggerProfitTake>,
        target_mint: Pubkey,
        oracle_price: u64,
    ) -> Result<()> {
        instructions::trigger_profit_take::handler(ctx, target_mint, oracle_price)
    }

    // ── Emergency Stop System ─────────────────────────────────────────────────

    /// Pause copy-execution for a vault (copier-owned).
    pub fn pause_copying(ctx: Context<PauseCopying>) -> Result<()> {
        instructions::pause_copying::pause_handler(ctx)
    }

    /// Resume copy-execution after a manual or auto pause (copier-owned).
    pub fn resume_copying(ctx: Context<PauseCopying>) -> Result<()> {
        instructions::pause_copying::resume_handler(ctx)
    }

    /// Admin-only emergency withdrawal.
    /// Requires RiskConfig.emergency_risk_override == true.
    pub fn emergency_withdraw(ctx: Context<EmergencyWithdraw>) -> Result<()> {
        instructions::emergency_withdraw::handler(ctx)
    }

    // ── Stop-Loss System ──────────────────────────────────────────────────────

    /// Configure stop-loss for a master vault (executor-only).
    /// Uses realloc so existing vaults are safely resized.
    pub fn configure_master_stop_loss(
        ctx: Context<ConfigureMasterStopLoss>,
        stop_loss_trigger_bps: u16,
        stop_loss_sell_bps: u16,
    ) -> Result<()> {
        instructions::configure_master_stop_loss::handler(
            ctx,
            stop_loss_trigger_bps,
            stop_loss_sell_bps,
        )
    }

    /// Permissionless stop-loss trigger.
    pub fn trigger_stop_loss(
        ctx: Context<TriggerStopLoss>,
        target_mint: Pubkey,
        oracle_price: u64,
    ) -> Result<()> {
        instructions::trigger_stop_loss::handler(ctx, target_mint, oracle_price)
    }

    // ── Week 9: Tier System (M3) ──────────────────────────────────────────────

    /// Initialize the protocol-wide TierConfig PDA.
    pub fn initialize_tier_config(ctx: Context<InitializeTierConfig>, admin: Pubkey) -> Result<()> {
        instructions::initialize_tier_config::handler(ctx, admin)
    }

    pub fn emergency_cleanup(ctx: Context<EmergencyCleanup>) -> Result<()> {
        instructions::emergency_cleanup::handler(ctx)
    }

    /// Update TierConfig thresholds or revenue splits (authority-only).
    #[allow(clippy::too_many_arguments)]
    pub fn update_tier_config(
        ctx: Context<UpdateTierConfig>,
        community_min_trades: Option<u32>,
        community_min_volume_usd: Option<u64>,
        community_min_activity_days: Option<u16>,
        community_min_win_rate_bps: Option<u16>,
        community_max_drawdown_bps: Option<u16>,
        community_min_copiers: Option<u32>,
        community_trader_fee_bps: Option<u16>,
        rising_min_trades: Option<u32>,
        rising_min_volume_usd: Option<u64>,
        rising_min_track_record_days: Option<u16>,
        rising_min_win_rate_bps: Option<u16>,
        rising_max_drawdown_bps: Option<u16>,
        rising_min_aum_usd: Option<u64>,
        rising_min_copier_retention_bps: Option<u16>,
        rising_trader_fee_bps: Option<u16>,
        verified_min_trades: Option<u32>,
        verified_min_volume_usd: Option<u64>,
        verified_min_track_record_days: Option<u16>,
        verified_min_win_rate_bps: Option<u16>,
        verified_max_drawdown_bps: Option<u16>,
        verified_min_aum_usd: Option<u64>,
        verified_min_copiers: Option<u32>,
        verified_trader_fee_bps: Option<u16>,
        elite_min_volume_usd: Option<u64>,
        elite_min_aum_usd: Option<u64>,
        elite_min_track_record_days: Option<u16>,
        elite_max_drawdown_bps: Option<u16>,
        elite_min_copiers: Option<u32>,
        elite_trader_fee_bps: Option<u16>,
        institutional_min_volume_usd: Option<u64>,
        institutional_min_aum_usd: Option<u64>,
        institutional_min_track_record_days: Option<u16>,
        institutional_max_drawdown_bps: Option<u16>,
        institutional_trader_fee_bps: Option<u16>,
        new_authority: Option<Pubkey>,
        new_admin: Option<Pubkey>,
    ) -> Result<()> {
        instructions::update_tier_config::handler(
            ctx,
            community_min_trades,
            community_min_volume_usd,
            community_min_activity_days,
            community_min_win_rate_bps,
            community_max_drawdown_bps,
            community_min_copiers,
            community_trader_fee_bps,
            rising_min_trades,
            rising_min_volume_usd,
            rising_min_track_record_days,
            rising_min_win_rate_bps,
            rising_max_drawdown_bps,
            rising_min_aum_usd,
            rising_min_copier_retention_bps,
            rising_trader_fee_bps,
            verified_min_trades,
            verified_min_volume_usd,
            verified_min_track_record_days,
            verified_min_win_rate_bps,
            verified_max_drawdown_bps,
            verified_min_aum_usd,
            verified_min_copiers,
            verified_trader_fee_bps,
            elite_min_volume_usd,
            elite_min_aum_usd,
            elite_min_track_record_days,
            elite_max_drawdown_bps,
            elite_min_copiers,
            elite_trader_fee_bps,
            institutional_min_volume_usd,
            institutional_min_aum_usd,
            institutional_min_track_record_days,
            institutional_max_drawdown_bps,
            institutional_trader_fee_bps,
            new_authority,
            new_admin,
        )
    }

    /// Admin confirms or rejects a staged tier downgrade.
    pub fn approve_tier_downgrade(ctx: Context<ApproveTierDowngrade>, reject: bool) -> Result<()> {
        instructions::approve_tier_downgrade::handler(ctx, reject)
    }

    /// Admin attests to off-chain criteria (KYC, risk-adjusted returns, etc).
    pub fn set_verified_flags(ctx: Context<SetVerifiedFlags>, new_flags: u8) -> Result<()> {
        instructions::set_verified_flags::handler(ctx, new_flags)
    }

    // ── M4: Governance ────────────────────────────────────────────────────────

    /// M4: Initialize the root GovernanceConfig PDA.
    /// MUST be called first on any fresh Zephyr deployment.
    pub fn initialize_governance_config(
        ctx: Context<InitializeGovernanceConfig>,
        emergency_admin: Pubkey,
        timelock_seconds: i64,
        upgrade_authority: Pubkey,
    ) -> Result<()> {
        instructions::initialize_governance_config::handler(
            ctx,
            emergency_admin,
            timelock_seconds,
            upgrade_authority,
        )
    }

    /// M4: Update non-authority fields in GovernanceConfig (primary_authority only).
    pub fn update_governance_config(
        ctx: Context<UpdateGovernanceConfig>,
        new_emergency_admin: Option<Pubkey>,
        new_timelock_seconds: Option<i64>,
        new_upgrade_authority: Option<Pubkey>,
        new_min_proposal_threshold: Option<u64>,
    ) -> Result<()> {
        instructions::update_governance_config::handler(
            ctx,
            new_emergency_admin,
            new_timelock_seconds,
            new_upgrade_authority,
            new_min_proposal_threshold,
        )
    }

    /// M4: Initiate a timelocked authority transfer.
    /// The new authority must call accept_authority after the timelock expires.
    pub fn transfer_authority(
        ctx: Context<TransferAuthority>,
        new_authority: Pubkey,
    ) -> Result<()> {
        instructions::transfer_authority::handler(ctx, new_authority)
    }

    /// M4: Accept a pending authority transfer (called by the new authority
    /// after the timelock has elapsed).
    pub fn accept_authority(ctx: Context<AcceptAuthority>) -> Result<()> {
        instructions::accept_authority::handler(ctx)
    }

    /// M4: Cancel a pending authority transfer (called by the current authority).
    pub fn cancel_authority_transfer(ctx: Context<CancelAuthorityTransfer>) -> Result<()> {
        instructions::cancel_authority_transfer::handler(ctx)
    }

    /// M4: Toggle the protocol-wide emergency pause (emergency_admin only).
    /// Blocks all new vault operations; withdrawals and risk management remain open.
    pub fn emergency_pause_protocol(
        ctx: Context<EmergencyPauseProtocol>,
        enable: bool,
    ) -> Result<()> {
        instructions::emergency_pause_protocol::handler(ctx, enable)
    }

    /// Migration: Reset total_realized_profit to 0 for a master vault.
    /// Required because calculate_pnl was missing PRICE_PRECISION division,
    /// producing values 1,000,000x too large. Resets high_water_mark as well.
    pub fn reset_master_realized_profit(ctx: Context<ResetRealizedProfit>) -> Result<()> {
        instructions::reset_realized_profit::handler_master(ctx)
    }

    /// Migration: Reset total_realized_profit to 0 for a copier vault.
    /// Copier vaults used calculate_realized_pnl (correct), but resetting
    /// keeps both vault types consistent after the master vault fix.
    pub fn reset_copier_realized_profit(ctx: Context<ResetCopierRealizedProfit>) -> Result<()> {
        instructions::reset_realized_profit::handler_copier(ctx)
    }
}
