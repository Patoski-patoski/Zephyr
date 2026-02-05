// smart contract/programs/zephyr/src/error.rs

use anchor_lang::prelude::*;

#[error_code]
pub enum VaultError {

    #[msg("Insufficient balance for withdrawal")]
    InsufficientBalance,

    #[msg("Invalid risk parameters provided")]
    InvalidRiskParams,

    #[msg("The provided fee configuration exceeds protocol maximums")]
    InvalidFeeConfig,

    #[msg("invalid amount p must be greate than 0")]
    InvalidAmount,

    #[msg("vault is currently paused")]
    VaultPaused,

    #[msg("Trade size exceeds maximum allowed")]
    TradeSizeExceeded,

    #[msg("Maximum loss limit exceeded")]
    MaxLossExceeded,

    #[msg("Maximum drawdown exceeded")]
    MaxDrawdownExceeded,

    #[msg("The Master Execution Vault is currently paused and cannot accept new copiers")]
    MasterVaultPaused,

    #[msg("Arithemetic overflow")]
    MathOverflow,

    #[msg("unauthorized access - you do not own this vault")]
    UnauthorizedAccess,

}