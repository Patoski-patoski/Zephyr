// src/smart_contract/programs/zephyr/src/instructions/mod.rs

#![allow(ambiguous_glob_reexports)]

pub mod call_trade;
pub mod close_copier_vault;
pub mod copier_status;
pub mod deposit;
pub mod emergency_override;
pub mod emergency_withdraw;
pub mod initialize_config;
pub mod initialize_copier_vault;
pub mod initialize_master_vault;
pub mod initialize_risk_config;
pub mod master_status;
pub mod mirror_trade;
pub mod pause_copying;
pub mod trigger_profit_take;
pub mod trigger_stop_loss;
pub mod update_config;
pub mod update_fee_wallet;
pub mod update_risk_config;
pub mod update_risk_params;
pub mod withdraw;
pub mod initialize_tier_config;
pub mod update_tier_config;
pub mod set_verified_flags;
pub mod approve_tier_downgrade;

pub use call_trade::*;
pub use close_copier_vault::*;
pub use copier_status::*;
pub use deposit::*;
pub use emergency_override::*;
pub use emergency_withdraw::*;
pub use initialize_config::*;
pub use initialize_copier_vault::*;
pub use initialize_master_vault::*;
pub use initialize_risk_config::*;
pub use master_status::*;
pub use mirror_trade::*;
pub use pause_copying::*;
pub use trigger_profit_take::*;
pub use trigger_stop_loss::*;
pub use update_config::*;
pub use update_fee_wallet::*;
pub use update_risk_config::*;
pub use update_risk_params::*;
pub use withdraw::*;
pub use initialize_tier_config::*;
pub use update_tier_config::*;
pub use set_verified_flags::*;
pub use approve_tier_downgrade::*;
