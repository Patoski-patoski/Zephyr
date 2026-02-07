// smart_contract/programs/zephyr/src/errors.rs

use anchor_lang::prelude::*;

#[error_code]
pub enum VaultError {

    #[msg("Master vault is paused")]
    MasterVaultPaused,

    #[msg("Master Vault is not paused.")]
    MasterVaultNotPaused,

    #[msg("Master Execution Vault not found")]
    MasterVaultNotFound,

    #[msg("Copier Vault is currently paused")]
    CopierVaultPaused,

    #[msg("Copier Vault is not paused.")]
    CopierVaultNotPaused,

    #[msg("Trade size exceeds maximum allowed")]
    TradeSizeExceeded,

    #[msg("Invalid risk parameters provided")]
    InvalidRiskParams,

    #[msg("Maximum loss limit exceeded")]
    MaxLossExceeded,

    #[msg("Maximum drawdown exceeded")]
    MaxDrawdownExceeded,

    #[msg("Insufficient balance for withdrawal")]
    InsufficientBalance,

    #[msg("Arithmetic overflow")]
    MathOverflow,

    #[msg("Unauthorized access - you do not own this vault")]
    UnauthorizedAccess,

    // NEW ERRORS FOR MASTER EXECUTION VAULT
    #[msg("Invalid fee configuration - exceeds maximum allowed")]
    InvalidFeeConfig,

    #[msg("Unauthorized - you are not the master of this vault")]
    UnauthorizedMaster,

    #[msg("Invalid trade amount - must be greater than 0")]
    InvalidTradeAmount,

    #[msg("Invalid token pair - tokens cannot be the same")]
    InvalidTokenPair,

    #[msg("Cannot execute trade from wallet - must use Master Execution Vault")]
    TradeFromWalletNotAllowed,

    #[msg("Invalid allocation percentage. Must be between 1 and 100.")]
    InvalidAllocationPercentage,
}