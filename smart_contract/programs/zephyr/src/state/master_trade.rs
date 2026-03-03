// smart_contract/programs/zephyr/src/state/master_trade.rs
//
// Execution Architecture Spec Phase 2: Slot-Level Deterministic Execution.
// Stored when active_copier_count > atomic_threshold; copiers reference this
// and enforce current_slot <= execution_slot + slot_grace_window.

use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct MasterTrade {
    pub master_vault: Pubkey,
    pub position_id: u64,
    pub asset_mint: Pubkey,
    pub trade_type: u8, // 0=Buy, 1=Sell, 2=PartialSell
    pub master_amount: u64,
    pub execution_slot: u64,
    pub execution_price: u64,
    pub timestamp: i64,
    pub bump: u8,
}

impl MasterTrade {
    pub const SEED: &'static [u8] = b"master_trade";
}
