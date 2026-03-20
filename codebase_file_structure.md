# File Tree: zephyr

**Generated:** 3/20/2026, 2:16:34 PM
**Root Path:** `/Users/mac/projects/zephyr`

```markdown
├── 📁 .github
│   └── 📁 workflows
│       ├── ⚙️ backend-ci.yml
│       └── ⚙️ backend-deploy.yml
├── 📁 backend
│   ├── 📁 logs
│   ├── 📁 src
│   │   ├── 📁 config
│   │   │   └── 📄 logger.ts
│   │   ├── 📁 middleware
│   │   │   ├── 📄 auth.ts
│   │   │   ├── 📄 rateLimiter.ts
│   │   │   └── 📄 requestLogger.ts
│   │   ├── 📁 public
│   │   │   ├── 🌐 test-auth.html
│   │   │   └── 🌐 vault-test.html
│   │   ├── 📁 routes
│   │   │   ├── 📄 auth.ts
│   │   │   ├── 📄 profitTake.ts
│   │   │   ├── 📄 risk.ts
│   │   │   ├── 📄 schema.ts
│   │   │   ├── 📄 tier.ts
│   │   │   ├── 📄 users.ts
│   │   │   └── 📄 vaults.ts
│   │   ├── 📁 services
│   │   │   ├── 📁 events
│   │   │   │   ├── 📄 handleDepositEvent.ts
│   │   │   │   ├── 📄 handleStatusChangedEvents.ts
│   │   │   │   ├── 📄 handleTradeExecutedEvent.ts
│   │   │   │   ├── 📄 handleVaultCreatedEvent.ts
│   │   │   │   └── 📄 handleWithdrawalEvent.ts
│   │   │   ├── 📁 repository
│   │   │   │   ├── 📄 CopierVaultRepository.ts
│   │   │   │   ├── 📄 MasterVaultRepository.ts
│   │   │   │   └── 📄 UserRepository.ts
│   │   │   ├── 📄 AnnalyticsAggregationService.ts
│   │   │   ├── 📄 CopierVaultService.ts
│   │   │   ├── 📄 EventListenerService.ts
│   │   │   ├── 📄 IndexerService.ts
│   │   │   ├── 📄 JupiterService.ts
│   │   │   ├── 📄 MasterVaultService.ts
│   │   │   ├── 📄 ObserverPatternIndexer.ts
│   │   │   ├── 📄 ProfitTakenMonitorService.ts
│   │   │   ├── 📄 RiskService.ts
│   │   │   ├── 📄 SolanaService.ts
│   │   │   ├── 📄 TierService.ts
│   │   │   └── 📄 UserService.ts
│   │   ├── 📁 tests
│   │   │   ├── 📁 integration
│   │   │   │   ├── 📁 helpers
│   │   │   │   │   └── 📄 db.ts
│   │   │   │   ├── 📄 analytics.integration.test.ts
│   │   │   │   └── 📄 setup.integration.test.ts
│   │   │   ├── 📁 middleware
│   │   │   │   └── 📄 auth.test.ts
│   │   │   ├── 📁 routes
│   │   │   │   ├── 📄 auth.test.ts
│   │   │   │   ├── 📄 profitTake.test.ts
│   │   │   │   ├── 📄 risk.test.ts
│   │   │   │   ├── 📄 tier.test.ts
│   │   │   │   ├── 📄 users.test.ts
│   │   │   │   └── 📄 vaults.test.ts
│   │   │   ├── 📁 services
│   │   │   │   ├── 📄 AnalyticAggregationService.test.ts
│   │   │   │   ├── 📄 CopierVaultService.test.ts
│   │   │   │   ├── 📄 EventListenerService.test.ts
│   │   │   │   ├── 📄 MasterVaultService.test.ts
│   │   │   │   ├── 📄 ObserverPatternIndexer.test.ts
│   │   │   │   ├── 📄 ProfitTakeMonitorService.test.ts
│   │   │   │   ├── 📄 RiskService.test.ts
│   │   │   │   ├── 📄 TierService.test.ts
│   │   │   │   └── 📄 UserService.test.ts
│   │   │   ├── 📁 utils
│   │   │   │   ├── 📄 auth.test.ts
│   │   │   │   ├── 📄 jwt.test.ts
│   │   │   │   ├── 📄 oracle.test.ts
│   │   │   │   └── 📄 serialization.test.ts
│   │   │   └── 📄 setup.ts
│   │   ├── 📁 types
│   │   ├── 📁 utils
│   │   │   ├── 📁 errors
│   │   │   │   ├── 📄 ApiError.ts
│   │   │   │   └── 📄 zodError.ts
│   │   │   ├── 📄 auth.ts
│   │   │   ├── 📄 jwt.ts
│   │   │   ├── 📄 orcale.ts
│   │   │   ├── 📄 performanceLogger.ts
│   │   │   └── 📄 serialization.ts
│   │   └── 📄 index.ts
│   ├── ⚙️ .gitignore
│   ├── ⚙️ .mocharc.integration.json
│   ├── ⚙️ .prettierrc
│   ├── 📝 README.md
│   ├── 📝 architecture.md
│   ├── 📄 eslint.config.js
│   ├── 📄 jest.config.ts
│   ├── ⚙️ openapi.yaml
│   ├── ⚙️ package-lock.json
│   ├── ⚙️ package.json
│   └── ⚙️ tsconfig.json
├── 📁 packages
│   ├── 📁 zephyr-db
│   │   ├── 📁 prisma
│   │   │   ├── 📁 migrations
│   │   │   │   ├── 📁 20260203140305_add
│   │   │   │   │   └── 📄 migration.sql
│   │   │   │   ├── 📁 20260206065656_add_vault_event_model
│   │   │   │   │   └── 📄 migration.sql
│   │   │   │   ├── 📁 20260207080259_add_vault_events_table
│   │   │   │   │   └── 📄 migration.sql
│   │   │   │   ├── 📁 20260207082527_add_vault_events_table
│   │   │   │   │   └── 📄 migration.sql
│   │   │   │   ├── 📁 20260216125555_update_vault_schemas
│   │   │   │   │   └── 📄 migration.sql
│   │   │   │   ├── 📁 20260307083441_init
│   │   │   │   │   └── 📄 migration.sql
│   │   │   │   ├── 📁 20260310183045_add_m3_tier_fields
│   │   │   │   │   └── 📄 migration.sql
│   │   │   │   ├── 📁 20260318132717_add_fee_bps
│   │   │   │   │   └── 📄 migration.sql
│   │   │   │   └── ⚙️ migration_lock.toml
│   │   │   └── 📄 schema.prisma
│   │   ├── 📁 src
│   │   │   ├── 📁 generated
│   │   │   │   └── 📁 prisma
│   │   │   │       ├── 📁 internal
│   │   │   │       │   ├── 📄 class.ts
│   │   │   │       │   ├── 📄 prismaNamespace.ts
│   │   │   │       │   └── 📄 prismaNamespaceBrowser.ts
│   │   │   │       ├── 📁 models
│   │   │   │       │   ├── 📄 CopierVault.ts
│   │   │   │       │   ├── 📄 MasterExecutionVault.ts
│   │   │   │       │   ├── 📄 Nonce.ts
│   │   │   │       │   ├── 📄 PerformanceSnapshot.ts
│   │   │   │       │   ├── 📄 TierHistoryEntry.ts
│   │   │   │       │   ├── 📄 Trade.ts
│   │   │   │       │   ├── 📄 User.ts
│   │   │   │       │   └── 📄 VaultEvent.ts
│   │   │   │       ├── 📁 runtime
│   │   │   │       ├── 📄 browser.ts
│   │   │   │       ├── 📄 client.ts
│   │   │   │       ├── 📄 commonInputTypes.ts
│   │   │   │       ├── 📄 enums.ts
│   │   │   │       ├── 📄 models.ts
│   │   │   │       ├── 📄 wasm-edge-light-loader.mjs
│   │   │   │       └── 📄 wasm-worker-loader.mjs
│   │   │   ├── 📄 client.d.ts
│   │   │   ├── 📄 client.js
│   │   │   ├── 📄 client.ts
│   │   │   ├── 📄 index.d.ts
│   │   │   └── 📄 index.ts
│   │   ├── ⚙️ .gitignore
│   │   ├── ⚙️ package.json
│   │   ├── 📄 prisma.config.ts
│   │   └── ⚙️ tsconfig.json
│   └── 📁 zephyr-program
│       ├── 📁 src
│       │   ├── 📁 idl
│       │   │   └── ⚙️ zephyr.json
│       │   ├── 📁 types
│       │   │   └── 📄 zephyr.ts
│       │   ├── 📄 index.d.ts
│       │   └── 📄 index.ts
│       ├── ⚙️ .gitignore
│       ├── ⚙️ package.json
│       └── ⚙️ tsconfig.json
├── 📁 scripts
│   └── 📄 sync-program-artifacts.sh
├── 📁 zephyr-analytics
│   ├── 📁 src
│   │   ├── 📁 config
│   │   │   └── 📄 logger.ts
│   │   ├── 📁 services
│   │   │   ├── 📁 repository
│   │   │   │   ├── 📄 CopierVaultRepository.ts
│   │   │   │   └── 📄 MasterVaultRepository.ts
│   │   │   ├── 📄 AnnalyticsAggregationService.ts
│   │   │   ├── 📄 IndexerService.ts
│   │   │   ├── 📄 ObserverPatternIndexer.ts
│   │   │   └── 📄 RiskService.ts
│   │   ├── 📁 utils
│   │   │   ├── 📁 errors
│   │   │   │   └── 📄 ApiError.ts
│   │   │   └── 📄 orcale.ts
│   │   └── 📄 index.ts
│   ├── ⚙️ .gitignore
│   ├── 📝 README.md
│   ├── ⚙️ package.json
│   └── ⚙️ tsconfig.json
├── 📁 zephyr-backend
│   ├── 📁 logs
│   ├── 📁 src
│   │   ├── 📁 config
│   │   │   └── 📄 logger.ts
│   │   ├── 📁 middleware
│   │   │   ├── 📄 auth.ts
│   │   │   ├── 📄 rateLimiter.ts
│   │   │   └── 📄 requestLogger.ts
│   │   ├── 📁 public
│   │   │   ├── 🌐 test-auth.html
│   │   │   └── 🌐 vault-test.html
│   │   ├── 📁 routes
│   │   │   ├── 📄 auth.ts
│   │   │   ├── 📄 profitTake.ts
│   │   │   ├── 📄 risk.ts
│   │   │   ├── 📄 schema.ts
│   │   │   ├── 📄 tier.ts
│   │   │   ├── 📄 users.ts
│   │   │   └── 📄 vaults.ts
│   │   ├── 📁 services
│   │   │   ├── 📁 events
│   │   │   │   ├── 📄 handleDepositEvent.ts
│   │   │   │   ├── 📄 handleStatusChangedEvents.ts
│   │   │   │   ├── 📄 handleTradeExecutedEvent.ts
│   │   │   │   ├── 📄 handleVaultCreatedEvent.ts
│   │   │   │   └── 📄 handleWithdrawalEvent.ts
│   │   │   ├── 📁 repository
│   │   │   │   ├── 📄 CopierVaultRepository.ts
│   │   │   │   ├── 📄 MasterVaultRepository.ts
│   │   │   │   └── 📄 UserRepository.ts
│   │   │   ├── 📄 AnnalyticsAggregationService.ts
│   │   │   ├── 📄 CopierVaultService.ts
│   │   │   ├── 📄 EventListenerService.ts
│   │   │   ├── 📄 IndexerService.ts
│   │   │   ├── 📄 JupiterService.ts
│   │   │   ├── 📄 MasterVaultService.ts
│   │   │   ├── 📄 ObserverPatternIndexer.ts
│   │   │   ├── 📄 ProfitTakenMonitorService.ts
│   │   │   ├── 📄 RiskService.ts
│   │   │   ├── 📄 SolanaService.ts
│   │   │   ├── 📄 TierService.ts
│   │   │   └── 📄 UserService.ts
│   │   ├── 📁 tests
│   │   │   ├── 📁 integration
│   │   │   │   ├── 📁 helpers
│   │   │   │   │   └── 📄 db.ts
│   │   │   │   ├── 📄 analytics.integration.test.ts
│   │   │   │   └── 📄 setup.integration.test.ts
│   │   │   ├── 📁 middleware
│   │   │   │   └── 📄 auth.test.ts
│   │   │   ├── 📁 routes
│   │   │   │   ├── 📄 auth.test.ts
│   │   │   │   ├── 📄 profitTake.test.ts
│   │   │   │   ├── 📄 risk.test.ts
│   │   │   │   ├── 📄 tier.test.ts
│   │   │   │   ├── 📄 users.test.ts
│   │   │   │   └── 📄 vaults.test.ts
│   │   │   ├── 📁 services
│   │   │   │   ├── 📄 AnalyticAggregationService.test.ts
│   │   │   │   ├── 📄 CopierVaultService.test.ts
│   │   │   │   ├── 📄 EventListenerService.test.ts
│   │   │   │   ├── 📄 MasterVaultService.test.ts
│   │   │   │   ├── 📄 ObserverPatternIndexer.test.ts
│   │   │   │   ├── 📄 ProfitTakeMonitorService.test.ts
│   │   │   │   ├── 📄 RiskService.test.ts
│   │   │   │   ├── 📄 TierService.test.ts
│   │   │   │   └── 📄 UserService.test.ts
│   │   │   ├── 📁 utils
│   │   │   │   ├── 📄 auth.test.ts
│   │   │   │   ├── 📄 jwt.test.ts
│   │   │   │   ├── 📄 oracle.test.ts
│   │   │   │   └── 📄 serialization.test.ts
│   │   │   └── 📄 setup.ts
│   │   ├── 📁 types
│   │   ├── 📁 utils
│   │   │   ├── 📁 errors
│   │   │   │   ├── 📄 ApiError.ts
│   │   │   │   └── 📄 zodError.ts
│   │   │   ├── 📄 auth.ts
│   │   │   ├── 📄 jwt.ts
│   │   │   ├── 📄 orcale.ts
│   │   │   ├── 📄 performanceLogger.ts
│   │   │   └── 📄 serialization.ts
│   │   └── 📄 index.ts
│   ├── ⚙️ .gitignore
│   ├── ⚙️ .mocharc.integration.json
│   ├── ⚙️ .prettierrc
│   ├── 📝 README.md
│   ├── 📝 architecture.md
│   ├── 📄 eslint.config.js
│   ├── 📄 jest.config.ts
│   ├── ⚙️ openapi.yaml
│   ├── ⚙️ package-lock.json
│   ├── ⚙️ package.json
│   └── ⚙️ tsconfig.json
├── 📁 zephyr-indexer
│   ├── 📁 src
│   │   ├── 📁 config
│   │   │   └── 📄 logger.ts
│   │   ├── 📁 events
│   │   │   ├── 📄 handleDepositEvent.ts
│   │   │   ├── 📄 handleStatusChangedEvents.ts
│   │   │   ├── 📄 handleTradeExecutedEvent.ts
│   │   │   ├── 📄 handleVaultCreatedEvent.ts
│   │   │   └── 📄 handleWithdrawalEvent.ts
│   │   ├── 📁 services
│   │   │   ├── 📁 repository
│   │   │   │   ├── 📄 CopierVaultRepository.ts
│   │   │   │   └── 📄 MasterVaultRepository.ts
│   │   │   ├── 📄 CopierVaultService.ts
│   │   │   ├── 📄 EventListenerService.ts
│   │   │   ├── 📄 IndexerService.ts
│   │   │   ├── 📄 MasterVaultService.ts
│   │   │   ├── 📄 ObserverPatternIndexer.ts
│   │   │   ├── 📄 RiskService.ts
│   │   │   ├── 📄 SolanaService.ts
│   │   │   └── 📄 TierService.ts
│   │   ├── 📁 utils
│   │   │   ├── 📁 errors
│   │   │   │   └── 📄 ApiError.ts
│   │   │   └── 📄 orcale.ts
│   │   └── 📄 index.ts
│   ├── ⚙️ .env.example
│   ├── ⚙️ .gitignore
│   ├── 📝 README.md
│   ├── ⚙️ package.json
│   └── ⚙️ tsconfig.json
├── 📁 zephyr-program-tests
│   ├── 📁 tests
│   │   ├── 📁 tests
│   │   │   └── 📄 zephyr_all.ts
│   │   ├── 📄 zephyr_all.ts
│   │   ├── 📄 zephyr_m3_tier_tests.ts
│   │   ├── 📄 zephyr_observer_pattern_tests.ts
│   │   └── 📄 zephyr_trigger_profit_take.ts
│   ├── ⚙️ .gitignore
│   ├── ⚙️ Anchor.toml
│   ├── 📄 LICENSE
│   ├── 📝 README.md
│   ├── ⚙️ package-lock.json
│   ├── ⚙️ package.json
│   └── ⚙️ tsconfig.json
├── 📁 zephyr_program
│   ├── 📁 .github
│   │   └── 📁 workflows
│   │       └── ⚙️ ci.yml
│   ├── 📁 migrations
│   │   └── 📄 deploy.ts
│   ├── 📁 packages
│   │   └── 📁 zephyr-program
│   │       └── 📁 src
│   │           ├── 📁 idl
│   │           └── 📁 types
│   ├── 📁 programs
│   │   └── 📁 zephyr
│   │       ├── 📁 src
│   │       │   ├── 📁 instructions
│   │       │   │   ├── 🦀 approve_tier_downgrade.rs
│   │       │   │   ├── 🦀 call_trade.rs
│   │       │   │   ├── 🦀 claim_fees.rs
│   │       │   │   ├── 🦀 close_copier_vault.rs
│   │       │   │   ├── 🦀 copier_status.rs
│   │       │   │   ├── 🦀 deposit.rs
│   │       │   │   ├── 🦀 emergency_override.rs
│   │       │   │   ├── 🦀 emergency_withdraw.rs
│   │       │   │   ├── 🦀 initialize_config.rs
│   │       │   │   ├── 🦀 initialize_copier_vault.rs
│   │       │   │   ├── 🦀 initialize_master_vault.rs
│   │       │   │   ├── 🦀 initialize_risk_config.rs
│   │       │   │   ├── 🦀 initialize_tier_config.rs
│   │       │   │   ├── 🦀 master_status.rs
│   │       │   │   ├── 🦀 mirror_trade.rs
│   │       │   │   ├── 🦀 mod.rs
│   │       │   │   ├── 🦀 pause_copying.rs
│   │       │   │   ├── 🦀 set_verified_flags.rs
│   │       │   │   ├── 🦀 trigger_profit_take.rs
│   │       │   │   ├── 🦀 trigger_stop_loss.rs
│   │       │   │   ├── 🦀 update_config.rs
│   │       │   │   ├── 🦀 update_fee_wallet.rs
│   │       │   │   ├── 🦀 update_risk_config.rs
│   │       │   │   ├── 🦀 update_risk_params.rs
│   │       │   │   ├── 🦀 update_tier_config.rs
│   │       │   │   └── 🦀 withdraw.rs
│   │       │   ├── 📁 state
│   │       │   │   ├── 🦀 config.rs
│   │       │   │   ├── 🦀 copier_vault.rs
│   │       │   │   ├── 🦀 master_trade.rs
│   │       │   │   ├── 🦀 master_vault.rs
│   │       │   │   ├── 🦀 mod.rs
│   │       │   │   ├── 🦀 position_types.rs
│   │       │   │   ├── 🦀 risk_config.rs
│   │       │   │   └── 🦀 tier_config.rs
│   │       │   ├── 📁 utils
│   │       │   │   ├── 🦀 constants.rs
│   │       │   │   ├── 🦀 math.rs
│   │       │   │   ├── 🦀 mod.rs
│   │       │   │   ├── 🦀 oracle.rs
│   │       │   │   ├── 🦀 risk_checks.rs
│   │       │   │   └── 🦀 tier_calc.rs
│   │       │   ├── 🦀 constant.rs
│   │       │   ├── 🦀 errors.rs
│   │       │   └── 🦀 lib.rs
│   │       ├── ⚙️ Cargo.toml
│   │       └── 📝 architecture.md
│   ├── ⚙️ .gitignore
│   ├── ⚙️ .prettierignore
│   ├── ⚙️ Anchor.toml
│   ├── 📄 Cargo.lock
│   ├── ⚙️ Cargo.toml
│   ├── 📄 LICENSE
│   ├── 📝 README.md
│   ├── ⚙️ package.json
│   └── ⚙️ tsconfig.json
├── ⚙️ .gitignore
├── 📝 README.md
├── 📝 codebase_file_structure.md
├── ⚙️ package-lock.json
├── ⚙️ package.json
└── 📝 zephyr_tracker.md
```

---
Generated by FileTree Pro Extension
