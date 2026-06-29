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
    #[msg("You cannot copy your own vault")]
    CannotCopySelf,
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

    #[msg("Insufficient balance to pay platform fee")]
    InsufficientFeeBalance,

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
    // Week 6: Profit-Taking Errors
    // =========================================================
    #[msg("Profit threshold not yet met - current price is below take-profit trigger")]
    ProfitThresholdNotMet,

    #[msg("No open position to take profit on")]
    PositionNotOpen,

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

    #[msg("Vault must have zero balance and closed position before close")]
    VaultMustBeEmptyToClose,

    // --- Week 7: RiskConfig ---
    #[msg("Requested risk parameter exceeds the protocol-level cap.")]
    RiskParamExceedsCap,

    #[msg("Deposit below minimum required by RiskConfig")]
    DepositBelowMinimum,

    // =========================================================
    // Week 7: Stop-Loss & Daily Loss Errors
    // =========================================================
    #[msg("Stop-loss conditions are not yet met - no risk limit has been breached")]
    StopLossConditionNotMet,

    #[msg("Daily loss limit exceeded - vault has lost more than the configured daily maximum")]
    DailyLossLimitExceeded,

    #[msg("No balance available for emergency withdrawal")]
    EmergencyWithdrawZeroBalance,

    #[msg("Invalid daily loss limit basis points - must be between 1 and 10000")]
    InvalidDailyLossBps,

    // ── Misc ─────────────────────────────────────────────────────────────
    #[msg("Protocol is globally paused — no new operations allowed.")]
    GlobalPause,

    #[msg("No pending tier downgrade to approve or reject")]
    NoPendingDowngrade,

    // =========================================================
    // M4: Governance Errors
    // =========================================================
    /// Returned when a caller that is not governance_config.emergency_admin
    /// tries to invoke emergency_pause_protocol.
    #[msg("Only the emergency admin can toggle the protocol emergency pause")]
    UnauthorizedEmergencyAdmin,

    /// Returned by accept_authority when the timelock period has not yet elapsed.
    #[msg("Authority transfer timelock has not yet expired — wait before accepting")]
    TimelockNotExpired,

    /// Returned by accept_authority or cancel_authority_transfer when
    /// pending_authority is Pubkey::default() (no transfer in progress).
    #[msg("No pending authority transfer exists to accept or cancel")]
    NoPendingAuthorityTransfer,

    /// Returned when the protocol's global kill switch is active.
    /// Withdrawals, stop-loss, and profit-take are still permitted.
    #[msg("Protocol is under emergency pause — new operations are blocked")]
    ProtocolEmergencyPaused,

    /// Returned when an argument to a governance instruction is invalid
    /// (e.g. zero timelock on mainnet, default pubkey as emergency_admin).
    #[msg("Invalid governance parameter provided")]
    InvalidGovernanceParams,

    #[msg("Invalid vault state for this operation")]
    InvalidVaultState,

    #[msg("Caller is not the trusted executor for oracle-gated instructions")]
    UnauthorizedExecutor,

    /// Returned when a vault would need to open an 9th position slot.
    /// With multi-position vaults, MAX_ACTIVE_POSITIONS (8) is the hard cap.
    #[msg("Too many active positions — close one before opening another")]
    TooManyActivePositions,
}
