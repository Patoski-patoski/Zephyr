// smart_contract/programs/zephyr/src/errors.rs

use anchor_lang::prelude::*;

#[error_code]
pub enum VaultError {
    // --- Master Vault Specific (Global) ---
    #[msg("Master vault is currently paused")]
    MasterVaultPaused,

    #[msg("Master Vault is not paused")]
    MasterVaultNotPaused,

    #[msg("Master Execution Vault not found")]
    MasterVaultNotFound,

    #[msg("Unauthorized - you are not the master of this vault")]
    UnauthorizedMaster,

    #[msg("Invalid fee configuration - exceeds maximum allowed")]
    InvalidFeeConfig,

    #[msg("Master vault fees exceed maximum allowed in global config")]
    MasterFeeExceedsConfig,

    // --- Copier Vault Specific (Individual) ---
    #[msg("Copier Vault is currently paused")]
    CopierVaultPaused,

    #[msg("Copier Vault is not paused")]
    CopierVaultNotPaused,

    #[msg("Unauthorized access - you do not own this vault")]
    UnauthorizedAccess,

    // --- State Toggle Invariants ---
    #[msg("Vault is already in the requested state (Paused)")]
    VaultAlreadyPaused,

    #[msg("Vault is already in the requested state (Active)")]
    VaultNotPaused,

    // --- Risk & Validation ---
    #[msg("Trade size exceeds maximum allowed percentage")]
    TradeSizeExceeded,

    #[msg("Invalid risk parameters provided")]
    InvalidRiskParams,

    #[msg("Invalid take profit parameters")]
    InvalidTakeProfitParameters,

    #[msg("Maximum loss limit exceeded relative to total deposits")]
    MaxLossExceeded,

    #[msg("Maximum drawdown exceeded relative to peak balance")]
    MaxDrawdownExceeded,

    #[msg("Invalid allocation percentage. Must be between 1 and 100")]
    InvalidAllocationPercentage,

    // --- Financial & Math ---
    #[msg("Insufficient balance for this operation")]
    InsufficientBalance,

    #[msg("Arithmetic overflow or underflow occurred")]
    MathOverflow,

    #[msg("Invalid amount - must be greater than 0")]
    InvalidAmount,

    #[msg("Invalid trade amount")]
    InvalidTradeAmount,

    // --- Execution Limits ---
    #[msg("Invalid token pair - source and destination tokens cannot be the same")]
    InvalidTokenPair,

    #[msg("Direct wallet trades not allowed - must use Master Execution Vault")]
    TradeFromWalletNotAllowed,

    // =========================================================
    // Week 6: Profit-Taking Errors (NEW)
    // =========================================================
    /// Emitted by trigger_profit_take when the oracle price has not yet
    /// crossed the configured take_profit_trigger_bps threshold.
    #[msg("Profit threshold not yet met - current price is below take-profit trigger")]
    ProfitThresholdNotMet,

    /// Emitted by trigger_profit_take when the position is already Closed,
    /// or profit_taken is already true for this position cycle.
    #[msg("No open position to take profit on")]
    PositionNotOpen,

    /// Emitted when the calculated sell quantity rounds down to zero
    /// (position size too small relative to take_profit_sell_bps).
    #[msg("Sell quantity is zero - position size too small for partial sell")]
    SellQuantityZero,

    #[msg("Invalid oracle price provided")]
    InvalidOraclePrice,

    #[msg("Oracle prices diverge beyond maximum allowed threshold")]
    OracleDisagreement,

    // --- Execution Architecture (Atomic Fan-Out / Slot) ---
    #[msg("Atomic path requires exactly active_copier_count copier vault accounts")]
    AtomicCopierCountMismatch,

    #[msg("Copier vault does not belong to this master vault")]
    CopierVaultMasterMismatch,

    #[msg("Slot grace window exceeded - copier execution too late")]
    SlotGraceWindowExceeded,

    /// Withdraw all and close position before closing vault
    #[msg("Vault must have zero balance and closed position before close")]
    VaultMustBeEmptyToClose,

    // --- Week 7: RiskConfig ---
    #[msg("Requested risk parameter exceeds the protocol-level cap.")]
    RiskParamExceedsCap,

    #[msg("Deposit below minimum required by RiskConfig")]
    DepositBelowMinimum,

    // =========================================================
    // Week 7: Stop-Loss & Daily Loss Errors (NEW)
    // =========================================================
    /// Emitted by trigger_stop_loss when no risk limit has been breached.
    /// At least one of the max_loss_pct, max_drawdown_pct, stop_loss_trigger_bps,
    /// or daily_loss_limit_bps must be violated for the instruction to succeed.
    #[msg("Stop-loss conditions are not yet met - no risk limit has been breached")]
    StopLossConditionNotMet,

    /// Emitted by trigger_stop_loss or validate_daily_loss when the vault's
    /// accumulated daily loss exceeds daily_loss_limit_bps.
    #[msg("Daily loss limit exceeded - vault has lost more than the configured daily maximum")]
    DailyLossLimitExceeded,

    /// Emitted by emergency_withdraw when the vault has no available balance.
    #[msg("No balance available for emergency withdrawal")]
    EmergencyWithdrawZeroBalance,

    /// Emitted by update_risk_params when the stop-loss trigger bbps value
    /// is outside the allowed range (1-10000 when non-zero)
    #[msg("Invalid daily loss limit basis points - must be between 1 and 10000")]
    InvalidDailyLossBps,

    // ── Misc ─────────────────────────────────────────────────────────────
    #[msg("Protocol is globally paused — no new operations allowed.")]
    GlobalPause,

    #[msg("No pending tier downgrade to approve or reject")]
    NoPendingDowngrade,
}
