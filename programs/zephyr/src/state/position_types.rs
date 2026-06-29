// smart_contract/programs/zephyr/src/state/position_types.rs

use anchor_lang::prelude::*;

/// Maximum number of simultaneously-active positions a vault can hold.
///
/// Sized to fit in the SBF 4KB stack limit when stored in
/// `Account<'info, T>` wrappers (which copy `T` onto the stack). Each slot
/// is 82 bytes; 4 slots = 328 bytes added per vault account, leaving enough
/// headroom for instruction entry points.
///
/// To raise this above 4, refactor the vault accounts to
/// `#[account(zero_copy)]` and use `AccountLoader<'info, T>` so `T` is
/// referenced (not copied) from account data.
pub const MAX_ACTIVE_POSITIONS: usize = 4;

/// Position state machine for tracking position lifecycle
#[derive(
    AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace, Default,
)]
pub enum PositionState {
    /// No active position
    #[default]
    Closed,

    /// Position is fully open
    Open,

    /// Position has been partially closed (some profit taken)
    PartialClosed,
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
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, InitSpace)]
pub struct PositionData {
    /// Unique position ID (increments on full exit -> re-entry)
    pub position_id: u64,

    /// The asset mint this position holds.
    /// `Pubkey::default()` (all zeros) when the slot is inactive.
    pub asset_mint: Pubkey,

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
    pub last_updated: i64,
}

impl Default for PositionData {
    fn default() -> Self {
        Self {
            position_id: 0,
            asset_mint: Pubkey::default(),
            state: PositionState::Closed,
            entry_price: 0,
            size: 0,
            realized_profit: 0,
            profit_taken: false,
            opened_at: 0,
            last_updated: 0,
        }
    }
}

impl PositionData {
    /// True when this slot is actively holding an asset.
    pub fn is_active(&self) -> bool {
        self.state != PositionState::Closed && self.asset_mint != Pubkey::default()
    }

    /// Create a new position
    pub fn new(
        position_id: u64,
        asset_mint: Pubkey,
        entry_price: u64,
        size: u64,
        timestamp: i64,
    ) -> Self {
        Self {
            position_id,
            asset_mint,
            state: PositionState::Open,
            entry_price,
            size,
            realized_profit: 0,
            profit_taken: false,
            opened_at: timestamp,
            last_updated: timestamp,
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

    /// Reset a slot to the inactive state, freeing it for reuse.
    pub fn clear(&mut self) {
        *self = Self::default();
    }
}

/// Find the index of the slot holding `asset_mint`, or `None` if no
/// slot holds that mint.
pub fn find_position_slot(positions: &[PositionData], asset_mint: &Pubkey) -> Option<usize> {
    positions
        .iter()
        .position(|p| p.is_active() && p.asset_mint == *asset_mint)
}

/// Find the first inactive (empty) slot, or `None` if all are taken.
pub fn find_empty_slot(positions: &[PositionData]) -> Option<usize> {
    positions.iter().position(|p| !p.is_active())
}

/// True if every slot in `positions` is inactive (i.e. the vault holds no
/// active positions). Used by `close_copier_vault` to gate account closure.
pub fn is_all_positions_closed(positions: &[PositionData]) -> bool {
    positions.iter().all(|p| !p.is_active())
}
