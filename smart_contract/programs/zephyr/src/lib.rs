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

    /// Initialize a new copy trading vault
    pub fn initialize_vault(
        ctx: Context<InitializeCopierVault>,
        risk_params: RiskParams,
    ) -> Result<()> {
        instructions::initialize_copier_vault::handler(ctx, risk_params)
    }

    /// Deposit funds into vault
    pub fn deposit(
        ctx: Context<Deposit>,
        amount: u64,
    ) -> Result<()> {
        instructions::deposit::handler(ctx, amount)
    }

    /// Withdraw SOL from vault
    pub fn withdraw(
        ctx: Context<Withdraw>,
        amount: u64,
    ) -> Result<()> {
        instructions::withdraw::handler(ctx, amount)
    }
}