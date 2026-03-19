# Zephyr Architecture

programs/zephyr/
├── src/
│   ├── lib.rs                    # Entry point, program ID
│   ├── state/                    # Data structures (on-chain state)
│   │   ├── mod.rs
│   │   ├── vault.rs              # Vault account structure
│   │   ├── fee_vault.rs          # Fee vault structure
│   │   └── config.rs             # Global config (if needed)
│   ├── instructions/             # All program instructions
│   │   ├── mod.rs
│   │   ├── initialize_vault.rs   # Create new vault
│   │   ├── deposit.rs            # Deposit funds
│   │   ├── withdraw.rs           # Withdraw funds
│   │   ├── execute_trade.rs      # Copy trade execution
│   │   └── claim_fees.rs         # Master claims fees
│   ├── utils/                    # Helper functions
│   │   ├── mod.rs
│   │   ├── risk_checks.rs        # Risk validation logic
│   │   ├── math.rs               # Safe math operations
│   │   └── constants.rs          # Constants (max drawdown, etc.)
│   └── errors.rs                 # Custom error types
└── Cargo.toml
