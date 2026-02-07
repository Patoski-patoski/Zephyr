// src/smart_contract/programs/zephyr/src/instructions/mod.rs

#![allow(ambiguous_glob_reexports)]

pub mod initialize_copier_vault;
pub mod initialize_master_vault;
pub mod deposit;
pub mod execute_trade;
pub mod call_trade;
pub mod withdraw;
pub mod master_status;
pub mod copier_status;

pub use initialize_master_vault::*;
pub use initialize_copier_vault::*;
pub use call_trade::*;
pub use deposit::*;
pub use withdraw::*;
pub use master_status::*;
pub use copier_status::*;
