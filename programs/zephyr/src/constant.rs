/// Maximum values for risk parameters
pub const MAX_LOSS_PCT: u8 = 100;
pub const MAX_TRADE_SIZE_PCT: u8 = 100;
pub const MAX_DRAWDOWN_PCT: u8 = 100;

/// Fee percentage (basis point - 100 = 1%)
pub const PLATFORM_FEE_BPS : u16 = 2000; // 20%
pub const TRADER_FEE_BPS: u16 = 8000; // 80%

/// Vault seeds for PDA derivation
pub const VAULT_SEED: &[u8] = b"vault";
