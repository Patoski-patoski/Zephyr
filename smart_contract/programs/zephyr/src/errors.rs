// smart_contract/programs/zephyr/src/errors.rs

use anchor_lang::prelude::*;

#[error_code]
pub enum VaultError {
    #[msg("Invalid risk parameters provided")]
    InvalidRiskParams,

    #[msg("Vault is currently paused")]
    VaultPaused,

    #[msg("Trade size exceeds maximum allowed")]
    TradeSizeExceeded,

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

    #[msg("Invalid amount - must be greater than 0")]
    InvalidAmount,

    // NEW ERRORS FOR MASTER EXECUTION VAULT
    #[msg("Invalid fee configuration - exceeds maximum allowed")]
    InvalidFeeConfig,

    #[msg("Master vault is paused")]
    MasterVaultPaused,

    #[msg("Unauthorized - you are not the master of this vault")]
    UnauthorizedMaster,

    #[msg("Invalid trade amount")]
    InvalidTradeAmount,

    #[msg("Invalid token pair - tokens cannot be the same")]
    InvalidTokenPair,

    #[msg("Master Execution Vault not found")]
    MasterVaultNotFound,

    #[msg("Cannot execute trade from wallet - must use Master Execution Vault")]
    TradeFromWalletNotAllowed,
}