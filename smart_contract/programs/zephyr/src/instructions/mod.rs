// src/smart_contract/programs/zephyr/src/instructions/mod.rs

#![allow(ambiguous_glob_reexports)]

pub mod initialize_copier_vault;
pub mod initialize_master_vault;
pub mod initialize_config;
pub mod update_config;
pub mod deposit;
pub mod call_trade;
pub mod withdraw;
pub mod master_status;
pub mod copier_status;
pub mod update_fee_wallet;
pub mod mirror_trade;
pub mod trigger_profit_take;
pub mod close_copier_vault;
pub mod initialize_risk_config;
pub mod update_risk_config;
pub mod emergency_withdraw;
pub mod emergency_override;
pub mod pause_copying;
pub mod trigger_stop_loss;
pub mod update_risk_params;

pub use initialize_master_vault::*;
pub use initialize_copier_vault::*;
pub use initialize_config::*;
pub use update_config::*;
pub use call_trade::*;
pub use deposit::*;
pub use withdraw::*;
pub use master_status::*;
pub use copier_status::*;
pub use update_fee_wallet::*;
pub use mirror_trade::*;
pub use trigger_profit_take::*;
pub use close_copier_vault::*;
pub use initialize_risk_config::*;
pub use update_risk_config::*;
pub use emergency_withdraw::*;
pub use emergency_override::*;
pub use pause_copying::*;
pub use trigger_stop_loss::*;
pub use update_risk_params::*;
