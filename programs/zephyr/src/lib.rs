#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;


// declare modules

pub mod state;
pub mod instructions;
pub mod utils;
pub mod errors;

// import instruction handlers

declare_id!("3vz7ARNEp7k6GdEi9mpcLbfuJRRhyhJEK2BiRjpQi9CN");


#[program]
pub mod zephyr {
    use crate::instructions::initialize_vault::InitializeVault;

    use super::*;

    /// Initialize a new copy ytading vault
    pub fn initialize_vault(
        ctx: Context<InitializeVault>,
        bump: u8,
        risk_params: state::vault::RiskParams
    ) -> Result<()> {
        instructions::initialize_vault::handler(ctx, bump, risk_params)
    }

    /// Deposit funds into vault
    pub fn deposit(
        ctx: Context<Deposit>,
        amount: u64,
    ) -> Result<()> {
        instructions::deposit::handler(ctx, amount)
    }

    /// Withdraw funds from vault
    pub fn withfdraw(
        ctx: Context<Withdraw>,
        amount: u64,
    ) -> Result<()> {
        instructions::withdraw::handler(ctx, amount)
    }
}