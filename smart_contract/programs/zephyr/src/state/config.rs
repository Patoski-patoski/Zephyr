// smart_contract/programs/zephyr/src/state/config.rs

use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub platform_fee_bps: u16,
    pub trader_fee_bps: u16,
    pub max_success_fee: u16,
    pub max_volume_fee: u16,
    pub max_risk_pct: u8, // Max percentage for risk parameters (loss, trade size, drawdown)
    pub admin: Pubkey,
    pub bump: u8,
}

impl Config {
    pub const SEED: &'static [u8] = b"config";
}
