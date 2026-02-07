// smart_contract/programs/zephyr/src/lib.rs

#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
declare_id!("6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3");

pub mod instructions;
pub mod utils;
pub mod errors;
pub mod state;


use instructions::*;
use state::RiskParams;

#[program]
pub mod zephyr {
    use super::*;

    /// Initialize a Master Execution Vault for a master trader
    /// This is the ONLY way masters can exceute copy-triggering trades
    pub fn initialize_master_vault(
        ctx: Context<InitializeMasterVault>,
        fee_config: FeeConfig,
    ) -> Result<()> {
       instructions::initialize_master_vault::handler(ctx, fee_config)
    }

    /// Initialize copier vault linked to a Master Execution Vault
    pub fn initialize_copier_vault(
        ctx: Context<InitializeCopierVault>,
        risk_params: RiskParams,
    ) -> Result<()> {
        instructions::initialize_copier_vault::handler(ctx, risk_params)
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
    pub fn call_trade(
        ctx: Context<CallTrade>,
        trade_params: TradeParams,
    ) -> Result<()> {
        instructions::call_trade::handler(ctx, trade_params)
    }

    /// Deposit funds into copier vault
    pub fn deposit(
        ctx: Context<Deposit>,
        amount: u64,
    ) -> Result<()> {
        instructions::deposit::handler(ctx, amount)
    }

    /// Withdraw SOL from copier vault
    pub fn withdraw(
        ctx: Context<Withdraw>,
        amount: u64,
    ) -> Result<()> {
        instructions::withdraw::handler(ctx, amount)
    }
}