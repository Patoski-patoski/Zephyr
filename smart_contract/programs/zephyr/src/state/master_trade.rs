// smart_contract/programs/zephyr/src/state/master_trade.rs
//
// Execution Architecture Spec Phase 2: Slot-Level Deterministic Execution.
// Stored when active_copier_count > atomic_threshold; copiers reference this
// and enforce current_slot <= execution_slot + slot_grace_window.

use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct MasterTrade {
    pub trade_id: u64,
    pub mint: Pubkey,
    pub side: u8,
    pub amount: u64,
    pub execution_slot: u64,
    pub execution_price: u64,
    pub route_hash: [u8; 32],
    pub slippage_bps: u16,
}
