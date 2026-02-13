// smart_contract/programs/zephyr/src/state/position_types.rs

use anchor_lang::prelude::*;

/// Position state machine for tracking position lifecycle
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum PositionState {
    /// No active position
    Closed,

    /// Position is fully open
    Open,

    /// Position has been partially closed (some profit taken)
    PartialClosed,
}

impl Default for PositionState {
    fn default() -> Self {
        PositionState::Closed
    }
}

/// Trade type classification for events
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum TradeType {
    /// opening or adding to a position
    Buy,

    /// Fully closing a postion (100% exit)
    Sell,

    /// Partially closing a position (< 1000% exit)
    PartialSell,
}

/// Position data for tracking individual asset positions
/// This will be embedded in MasterExecution Vault and CopierVault
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, Default, InitSpace)]
pub struct PositionData {
    /// Unique position ID (increments on full exit -> re-entry)
    pub position_id: u64,

    /// Current state
    pub state: PositionState,
    
    /// Entry price (weighted average for partial re-enteries)
    /// Stored in basis point (e.g., $100.00 = 10000)
    pub entry_price: u64,

    /// Current position size (in basis units)
    pub size: u64,

    /// Realized profit from this position (accumulated)
    pub realized_profit: i64,

    /// Has profut-taken been triggered for this position?
    pub profit_taken: bool,

    /// Timestamp when position was opened
    pub opened_at: i64,

    /// Timestamp of last update 
    pub last_updated: i64
}

impl PositionData {
    /// Create a new position
    pub fn new(position_id: u64, entry_price: u64, size: u64, timestamp: i64) -> Self {
        Self {
            position_id,
            state: PositionState::Open,
            entry_price,
            size,
            realized_profit: 0,
            profit_taken: false,
            opened_at: timestamp,
            last_updated: timestamp
        }
    }

    /// Calculate current profit/loss percentage (in basis point)
    pub fn calculate_pnl_bps(&self, current_price: u64) -> i64 {
        if self.entry_price == 0 {
            return 0;
        }

        // PnL% = ((current_price - entry_price) / entry_price) * 10000
        let price_diff: i128 = (current_price as i128) - (self.entry_price as i128);
        let pnl_pbs: i128 = (price_diff * 10000) / (self.entry_price as i128);

        pnl_pbs as i64
    }

    /// Update entry price using weighted average (for partial re-enteries)
    pub fn update_weighted_entry_price(&mut self, additional_size: u64, additional_price: u64) {
        if self.size == 0 {
            self.entry_price = additional_price;
            self.size = additional_size;
        } else {
            let old_value: u128 = (self.size as u128) * (self.entry_price as u128);
            let new_value: u128 = (additional_size as u128) * (additional_price as u128);
            let total_size: u128 = (self.size as u128) + (additional_size as u128);

            self.entry_price = ((old_value + new_value) / total_size) as u64;
            self.size = total_size as u64;
        }
    }

    /// reduce position size (for partial exits)
    pub fn reduce_size(&mut self, amount: u64, realized_pnl: i64) {
        if amount >= self.size {
            self.size = 0;
            self.state = PositionState::Closed;
        } else {
            self.size -= amount;
            self.state = PositionState::PartialClosed
        }

        self.realized_profit += realized_pnl;
    }
}

