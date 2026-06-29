// Shared event structs for the zephyr program

use anchor_lang::prelude::*;

#[event]
pub struct WithdrawalEvent {
    pub vault: Pubkey,
    pub withdrawer: Pubkey,
    pub amount: u64,
    pub new_balance: u64,
    pub timestamp: i64,
}

#[event]
pub struct FeesClaimedEvent {
    pub vault: Pubkey,
    pub master: Pubkey,
    pub amount: u64,
    pub remaining_fees: u64,
    pub timestamp: i64,
}
