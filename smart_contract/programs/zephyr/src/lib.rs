// smart_contract/programs/zephyr/src/lib.rs

#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
// declare_id!("6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3");
declare_id!("FXHQojkVr7TF1x91VfynaaFqNb3BCRwxtrKjVZnqKBqv");

pub mod errors;
pub mod instructions;
pub mod state;
pub mod utils;

use instructions::*;
use state::RiskParams;
use instructions::mirror_trade::MirrorTradeParams;

#[program]
pub mod zephyr {
    use super::*;

    /// Initialize a Master Execution Vault for a master trader
    /// This is the ONLY way masters can execute copy-triggering trades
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

    /// Initialize program config
    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        platform_fee_bps: u16,
        trader_fee_bps: u16,
        max_success_fee_bps: u16,
        max_volume_fee_bps: u16,
        fee_wallet: Pubkey,
        admin: Pubkey,
        atomic_threshold: u16,
        slot_grace_window: u8,
        protocol_version: u8,
    ) -> Result<()> {
        instructions::initialize_config::handler(
            ctx,
            platform_fee_bps,
            trader_fee_bps,
            max_success_fee_bps,
            max_volume_fee_bps,
            fee_wallet,
            admin,
            atomic_threshold,
            slot_grace_window,
            protocol_version,
        )
    }
    pub fn update_config(
        ctx: Context<UpdateConfig>,
        platform_fee_bps: Option<u16>,
        trader_fee_bps: Option<u16>,
        max_success_fee_bps: Option<u16>,
        max_volume_fee_bps: Option<u16>,
        fee_wallet: Option<Pubkey>,
        new_authority: Option<Pubkey>,
        admin: Option<Pubkey>,
        atomic_threshold: Option<u16>,
        slot_grace_window: Option<u8>,
        protocol_version: Option<u8>,
    ) -> Result<()> {
        instructions::update_config::handler(
            ctx,
            platform_fee_bps,
            trader_fee_bps,
            max_success_fee_bps,
            max_volume_fee_bps,
            fee_wallet,
            new_authority,
            admin,
            atomic_threshold,
            slot_grace_window,
            protocol_version,
        )
    }

    /// Update the fee wallet address
    /// Enables migration: simple wallet -> multisig -> DAO
    pub fn update_fee_wallet(ctx: Context<UpdateFeeWallet>) -> Result<()> {
        instructions::update_fee_wallet::handler(ctx)
    }

    /// Initialize copier vault linked to a Master Execution Vault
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

    /// Master trader calls a trade through their Master Execution Vault
    /// This is the ONLY way to execute trades that copiers will mirror
    pub fn call_trade(ctx: Context<CallTrade>, trade_params: TradeParams) -> Result<()> {
        instructions::call_trade::handler(ctx, trade_params)
    }

    /// Deposit funds into copier vault
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        instructions::deposit::handler(ctx, amount)
    }

    /// Withdraw SOL from copier vault
    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        instructions::withdraw::handler(ctx, amount)
    }

    /// Close copier vault and decrement master's active_copier_count.
    /// Requires balance 0 and position closed (withdraw first, then close).
    pub fn close_copier_vault(ctx: Context<CloseCopierVault>) -> Result<()> {
        instructions::close_copier_vault::handler(ctx)
    }

    /// Week 7: Initialize RiskConfig PDA (protocol-level risk caps)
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

    /// Week 7: Update RiskConfig (authority-only)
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

    /// Week 7: Update vault-level risk parameters (copier-only)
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

    /// Week 7: Emergency override (admin-only) - toggle emergency_risk_override flag
    pub fn emergency_override(ctx: Context<EmergencyOverride>, enable: bool) -> Result<()> {
        instructions::emergency_override::handler(ctx, enable)
    }

    /// Mirror a master vault trade - called by the indexer service
    /// when it detects a TradeExecutedEvent
    pub fn mirror_trade(ctx: Context<MirrorTrade>, params: MirrorTradeParams) -> Result<()> {
        instructions::mirror_trade::handler(ctx, params)
    }

    /// Week 6: Trigger automated profit-taking for a master vault position.
    ///
    /// Can be called by anyone (permissionless) — the program enforces all rules:
    /// - Position must be open
    /// - profit_taken must be false
    /// - oracle_price must cross the take_profit_trigger_bps threshold
    ///
    /// After this fires, the backend ProfitTakeMonitorService executes the
    /// Jupiter swap and calls record_profit_take to settle the position.
    pub fn trigger_profit_take(
        ctx: Context<TriggerProfitTake>,
        oracle_price: u64,
    ) -> Result<()> {
        instructions::trigger_profit_take::handler(ctx, oracle_price)
    }

    // ── Emergency Stop System ─────────────────────────────────────────────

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


    // ── Stop-Loss System ──────────────────────────────────────────────────

    /// Permissionless stop-loss trigger.
    /// Any caller can submit oracle price; program enforces all rules on-chain.
    pub fn trigger_stop_loss(
        ctx: Context<TriggerStopLoss>,
        oracle_price: u64,
    ) -> Result<()> {
        instructions::trigger_stop_loss::handler(ctx, oracle_price)
    }


}
