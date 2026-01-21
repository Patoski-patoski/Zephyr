use anchor_lang::prelude::*;

#[error_code]
pub enum VaultError {
    #[msg("Invalid risk parameters provided")]
    InvalidRiskParams,

    #[msg("vault is currently paused")]
    VaultPaused,

    #[msg("Trade size exceeds maximum allowed")]
    TradeSizeExceeded,

    #[msg("Maximum loss limit exceeded")]
    MaxLossExceeded,

    #[msg("Maximum drawdown exceeded")]
    MaxDrawdownExceeded,

    #[msg("Insufficient balance for withdrawal")]
    InsufficientBalance,

    #[msg("Arithemetic overflow")]
    MathOverflow,

    #[msg("unauthorized access - you do not own this vault")]
    UnauthorizedAccess,

    #[msg("invalid amount p must be greate than 0")]
    InvalidAmount,
}