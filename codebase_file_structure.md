# File Tree: zephyr

**Generated:** 4/9/2026, 5:23:25 PM
**Root Path:** `/Users/mac/projects/zephyr`

```markdown
├── 📁 .github
│   ├── 📁 workflows
│   │   ├── ⚙️ backend-ci.yml
│   │   └── ⚙️ backend-deploy.yml
│   └── 📝 copilot-instructions.md
├── 📁 packages
│   ├── 📁 zephyr-core
│   │   ├── 📁 src
│   │   │   ├── 📁 config
│   │   │   │   ├── 📄 logger.d.ts
│   │   │   │   ├── 📄 logger.js
│   │   │   │   └── 📄 logger.ts
│   │   │   ├── 📁 services
│   │   │   │   └── 📄 SolanaService.ts
│   │   │   ├── 📁 utils
│   │   │   │   ├── 📁 errors
│   │   │   │   │   ├── 📄 ApiError.d.ts
│   │   │   │   │   ├── 📄 ApiError.js
│   │   │   │   │   └── 📄 ApiError.ts
│   │   │   │   ├── 📄 oracle.ts
│   │   │   │   ├── 📄 orcale.d.ts
│   │   │   │   ├── 📄 orcale.js
│   │   │   │   ├── 📄 serialization.d.ts
│   │   │   │   ├── 📄 serialization.js
│   │   │   │   └── 📄 serialization.ts
│   │   │   ├── 📄 index.d.ts
│   │   │   └── 📄 index.ts
│   │   ├── ⚙️ package.json
│   │   └── ⚙️ tsconfig.json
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
│   │   │   │   ├── 📁 20260320223553_social_features
│   │   │   │   │   └── 📄 migration.sql
│   │   │   │   ├── 📁 20260328155235_sync_db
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
│   │   │   │       │   ├── 📄 Candle.ts
│   │   │   │       │   ├── 📄 CopierVault.ts
│   │   │   │       │   ├── 📄 Follow.ts
│   │   │   │       │   ├── 📄 MasterExecutionVault.ts
│   │   │   │       │   ├── 📄 Nonce.ts
│   │   │   │       │   ├── 📄 Notification.ts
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
│       │   │   ├── 📄 zephyr.d.ts
│       │   │   ├── 📄 zephyr.js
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
│   │   ├── 📁 services
│   │   │   ├── 📄 AnalyticsAggregationService.ts
│   │   │   └── 📄 TierService.ts
│   │   ├── 📁 tests
│   │   │   ├── 📁 integration
│   │   │   │   ├── 📁 helpers
│   │   │   │   │   └── 📄 db.ts
│   │   │   │   ├── 📄 analytics.integration.test.ts
│   │   │   │   └── 📄 setup.integration.test.ts
│   │   │   ├── 📁 services
│   │   │   │   ├── 📄 AnalyticsAggregationService.test.ts
│   │   │   │   └── 📄 TierService.test.ts
│   │   │   └── 📄 setup.ts
│   │   └── 📄 index.ts
│   ├── ⚙️ .gitignore
│   ├── ⚙️ .mocharc.integration.json
│   ├── 📝 README.md
│   ├── 📄 jest.config.ts
│   ├── ⚙️ package.json
│   └── ⚙️ tsconfig.json
├── 📁 zephyr-backend
│   ├── 📁 src
│   │   ├── 📁 config
│   │   │   └── 📄 redis.ts
│   │   ├── 📁 middleware
│   │   │   ├── 📄 auth.ts
│   │   │   ├── 📄 rateLimiter.ts
│   │   │   └── 📄 requestLogger.ts
│   │   ├── 📁 routes
│   │   │   ├── 📄 auth.ts
│   │   │   ├── 📄 chart.ts
│   │   │   ├── 📄 internal.ts
│   │   │   ├── 📄 leaderboard.ts
│   │   │   ├── 📄 market.ts
│   │   │   ├── 📄 profitTake.ts
│   │   │   ├── 📄 risk.ts
│   │   │   ├── 📄 schema.ts
│   │   │   ├── 📄 social.ts
│   │   │   ├── 📄 tier.ts
│   │   │   ├── 📄 users.ts
│   │   │   └── 📄 vaults.ts
│   │   ├── 📁 services
│   │   │   ├── 📁 repository
│   │   │   │   ├── 📄 CopierVaultRepository.ts
│   │   │   │   ├── 📄 MasterVaultRepository.ts
│   │   │   │   └── 📄 UserRepository.ts
│   │   │   ├── 📄 ChartService.ts
│   │   │   ├── 📄 CopierVaultService.ts
│   │   │   ├── 📄 EventListenerService.ts
│   │   │   ├── 📄 FollowService.ts
│   │   │   ├── 📄 JupiterService.ts
│   │   │   ├── 📄 LeaderboardService.ts
│   │   │   ├── 📄 MarketDataService.ts
│   │   │   ├── 📄 MasterVaultService.ts
│   │   │   ├── 📄 NotificationService.ts
│   │   │   ├── 📄 OraclePriceService.ts
│   │   │   ├── 📄 ProfitTakenMonitorService.ts
│   │   │   ├── 📄 RiskService.ts
│   │   │   ├── 📄 TierService.ts
│   │   │   ├── 📄 UserService.ts
│   │   │   └── 📄 WebSocketService.ts
│   │   ├── 📁 tests
│   │   │   ├── 📁 integration
│   │   │   │   ├── 📁 helpers
│   │   │   │   │   └── 📄 db.ts
│   │   │   │   └── 📄 setup.integration.test.ts
│   │   │   ├── 📁 middleware
│   │   │   │   └── 📄 auth.test.ts
│   │   │   ├── 📁 routes
│   │   │   │   ├── 📄 auth.test.ts
│   │   │   │   ├── 📄 chart.test.ts
│   │   │   │   ├── 📄 profitTake.test.ts
│   │   │   │   ├── 📄 risk.test.ts
│   │   │   │   ├── 📄 social.test.ts
│   │   │   │   ├── 📄 tier.test.ts
│   │   │   │   ├── 📄 users.test.ts
│   │   │   │   └── 📄 vaults.test.ts
│   │   │   ├── 📁 services
│   │   │   │   ├── 📄 ChartService.test.ts
│   │   │   │   ├── 📄 CopierVaultService.test.ts
│   │   │   │   ├── 📄 EventListenerService.test.ts
│   │   │   │   ├── 📄 FollowService.test.ts
│   │   │   │   ├── 📄 LeaderboardService.test.ts
│   │   │   │   ├── 📄 MasterVaultService.test.ts
│   │   │   │   ├── 📄 NotificationService.test.ts
│   │   │   │   ├── 📄 OraclePriceService.test.ts
│   │   │   │   ├── 📄 ProfitTakeMonitorService.test.ts
│   │   │   │   ├── 📄 RiskService.test.ts
│   │   │   │   ├── 📄 TierService.test.ts
│   │   │   │   ├── 📄 UserService.test.ts
│   │   │   │   └── 📄 WebSocketService.test.ts
│   │   │   ├── 📁 utils
│   │   │   │   ├── 📄 auth.test.ts
│   │   │   │   ├── 📄 jwt.test.ts
│   │   │   │   ├── 📄 oracle.test.ts
│   │   │   │   └── 📄 serialization.test.ts
│   │   │   └── 📄 setup.ts
│   │   ├── 📁 utils
│   │   │   ├── 📁 errors
│   │   │   │   └── 📄 zodError.ts
│   │   │   ├── 📄 auth.ts
│   │   │   ├── 📄 jwt.ts
│   │   │   ├── 📄 performanceLogger.ts
│   │   │   └── 📄 user.ts
│   │   └── 📄 index.ts
│   ├── ⚙️ .gitignore
│   ├── ⚙️ .mocharc.integration.json
│   ├── ⚙️ .prettierrc
│   ├── 📝 README.md
│   ├── 📝 architecture.md
│   ├── 📄 eslint.config.js
│   ├── 📄 jest.config.ts
│   ├── ⚙️ nodemon.json
│   ├── ⚙️ openapi.yaml
│   ├── ⚙️ package-lock.json
│   ├── ⚙️ package.json
│   └── ⚙️ tsconfig.json
├── 📁 zephyr-indexer
│   ├── 📁 src
│   │   ├── 📁 events
│   │   │   ├── 📄 handleDepositEvent.ts
│   │   │   ├── 📄 handleStatusChangedEvents.ts
│   │   │   ├── 📄 handleTradeExecutedEvent.ts
│   │   │   ├── 📄 handleVaultCreatedEvent.ts
│   │   │   └── 📄 handleWithdrawalEvent.ts
│   │   ├── 📁 services
│   │   │   ├── 📄 EventListenerService.ts
│   │   │   ├── 📄 IndexerService.ts
│   │   │   ├── 📄 OHLCService.ts
│   │   │   └── 📄 ObserverPatternIndexer.ts
│   │   ├── 📁 tests
│   │   │   ├── 📁 services
│   │   │   │   ├── 📄 OHLCService.test.ts
│   │   │   │   └── 📄 ObserverPatternIndexer.test.ts
│   │   │   └── 📄 setup.ts
│   │   └── 📄 index.ts
│   ├── ⚙️ .env.example
│   ├── ⚙️ .gitignore
│   ├── 📝 README.md
│   ├── 📄 jest.config.ts
│   ├── ⚙️ package.json
│   └── ⚙️ tsconfig.json
├── 📁 zephyr-program-tests
│   ├── 📁 tests
│   │   ├── 📁 tests
│   │   │   └── 📄 zephyr_all.ts
│   │   ├── 📄 zephyr_all.ts
│   │   ├── 📄 zephyr_governance_tests.ts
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
├── 📁 zephyr-web
│   ├── 📁 public
│   │   ├── 📁 images
│   │   │   ├── 🖼️ Icon (1).svg
│   │   │   ├── 🖼️ Iconf.svg
│   │   │   ├── 🖼️ Shield_pro.svg
│   │   │   ├── 🖼️ Verifieda.svg
│   │   │   ├── 🖼️ activity.svg
│   │   │   ├── 🖼️ alert_triangle.svg
│   │   │   ├── 🖼️ all.svg
│   │   │   ├── 🖼️ arrowr.svg
│   │   │   ├── 🖼️ award_white.svg
│   │   │   ├── 🖼️ badgechek.svg
│   │   │   ├── 🖼️ balance.svg
│   │   │   ├── 🖼️ bar_chart3.svg
│   │   │   ├── 🖼️ barchart3.svg
│   │   │   ├── 🖼️ bell.svg
│   │   │   ├── 🖼️ blackshild.svg
│   │   │   ├── 🖼️ blue_award.svg
│   │   │   ├── 🖼️ book.svg
│   │   │   ├── 🖼️ bx_support.svg
│   │   │   ├── 🖼️ calendar.svg
│   │   │   ├── 🖼️ change.svg
│   │   │   ├── 🖼️ checkgreen.svg
│   │   │   ├── 🖼️ cheksheild.svg
│   │   │   ├── 🖼️ chevron.svg
│   │   │   ├── 🖼️ claim.svg
│   │   │   ├── 🖼️ clock.svg
│   │   │   ├── 🖼️ comment.svg
│   │   │   ├── 🖼️ connect.svg
│   │   │   ├── 🖼️ cop.svg
│   │   │   ├── 🖼️ copy.svg
│   │   │   ├── 🖼️ copycheck.svg
│   │   │   ├── 🖼️ dashh.svg
│   │   │   ├── 🖼️ data.svg
│   │   │   ├── 🖼️ deploy.svg
│   │   │   ├── 🖼️ disconnected.svg
│   │   │   ├── 🖼️ docs.svg
│   │   │   ├── 🖼️ docwall.svg
│   │   │   ├── 🖼️ dollar.svg
│   │   │   ├── 🖼️ dropdown.svg
│   │   │   ├── 🖼️ edit3.svg
│   │   │   ├── 🖼️ file.svg
│   │   │   ├── 🖼️ funnel.svg
│   │   │   ├── 🖼️ green_award.svg
│   │   │   ├── 🖼️ greencheck.svg
│   │   │   ├── 🖼️ hamburger.svg
│   │   │   ├── 🖼️ icon.svg
│   │   │   ├── 🖼️ key.svg
│   │   │   ├── 🖼️ layers.svg
│   │   │   ├── 🖼️ leaderboard.svg
│   │   │   ├── 🖼️ likes.svg
│   │   │   ├── 🖼️ liveperson.svg
│   │   │   ├── 🖼️ livetrade.svg
│   │   │   ├── 🖼️ master_dollar.svg
│   │   │   ├── 🖼️ master_one.svg
│   │   │   ├── 🖼️ master_play.svg
│   │   │   ├── 🖼️ master_ppl.svg
│   │   │   ├── 🖼️ master_sheild.svg
│   │   │   ├── 🖼️ master_star.svg
│   │   │   ├── 🖼️ master_trend.svg
│   │   │   ├── 🖼️ master_warn.svg
│   │   │   ├── 🖼️ medal.svg
│   │   │   ├── 🖼️ message.svg
│   │   │   ├── 🖼️ minus.svg
│   │   │   ├── 🖼️ mode2.svg
│   │   │   ├── 🖼️ modeicon.svg
│   │   │   ├── 🖼️ pad.svg
│   │   │   ├── 🖼️ padlock.svg
│   │   │   ├── 🖼️ people.svg
│   │   │   ├── 🖼️ person.svg
│   │   │   ├── 🖼️ plus.svg
│   │   │   ├── 🖼️ portfolio.svg
│   │   │   ├── 🖼️ position.svg
│   │   │   ├── 🖼️ profile.svg
│   │   │   ├── 🖼️ rank.svg
│   │   │   ├── 🖼️ redir.svg
│   │   │   ├── 🖼️ redirect.svg
│   │   │   ├── 🖼️ redirectlive.svg
│   │   │   ├── 🖼️ redirr.svg
│   │   │   ├── 🖼️ refresh.svg
│   │   │   ├── 🖼️ rising.svg
│   │   │   ├── 🖼️ round.svg
│   │   │   ├── 🖼️ sell.svg
│   │   │   ├── 🖼️ send.svg
│   │   │   ├── 🖼️ settings.svg
│   │   │   ├── 🖼️ sheild.svg
│   │   │   ├── 🖼️ sheildmarked.svg
│   │   │   ├── 🖼️ ship.svg
│   │   │   ├── 🖼️ solana.svg
│   │   │   ├── 🖼️ success.svg
│   │   │   ├── 🖼️ support.svg
│   │   │   ├── 🖼️ telegram.svg
│   │   │   ├── 🖼️ thunder.svg
│   │   │   ├── 🖼️ time.svg
│   │   │   ├── 🖼️ total.svg
│   │   │   ├── 🖼️ totalAum.svg
│   │   │   ├── 🖼️ trend.svg
│   │   │   ├── 🖼️ trendd.svg
│   │   │   ├── 🖼️ trending_Up.svg
│   │   │   ├── 🖼️ trendingup.svg
│   │   │   ├── 🖼️ twitter.svg
│   │   │   ├── 🖼️ usdc.svg
│   │   │   ├── 🖼️ users.svg
│   │   │   ├── 🖼️ wal.svg
│   │   │   ├── 🖼️ wallet.svg
│   │   │   ├── 🖼️ wallet_white.svg
│   │   │   ├── 🖼️ warn.svg
│   │   │   ├── 🖼️ white_ceck.svg
│   │   │   ├── 🖼️ white_check.svg
│   │   │   ├── 🖼️ whitethunder.svg
│   │   │   ├── 🖼️ yellow_arrow.svg
│   │   │   ├── 🖼️ yellow_award.svg
│   │   │   └── 🖼️ zap.svg
│   │   └── 🖼️ vite.svg
│   ├── 📁 src
│   │   ├── 📁 Context
│   │   │   └── 📄 GeneralContext.tsx
│   │   ├── 📁 Pages
│   │   │   ├── 📁 Components
│   │   │   │   ├── 📁 TierProgression
│   │   │   │   │   ├── 📁 components
│   │   │   │   │   │   ├── 📄 BenefitCard.tsx
│   │   │   │   │   │   ├── 📄 RemainingCard.tsx
│   │   │   │   │   │   ├── 📄 RequirementBar.tsx
│   │   │   │   │   │   └── 📄 TierStep.tsx
│   │   │   │   │   └── 📄 TierProgression.tsx
│   │   │   │   ├── 📄 BottomStats.tsx
│   │   │   │   ├── 📄 Card.tsx
│   │   │   │   ├── 📄 PerformanceChart.tsx
│   │   │   │   ├── 📄 ProfileHeader.tsx
│   │   │   │   ├── 📄 RiskCard.tsx
│   │   │   │   └── 📄 StatCard.tsx
│   │   │   ├── 📁 Visistorview
│   │   │   │   ├── 📁 components
│   │   │   │   │   ├── 📄 PerformanceSection.tsx
│   │   │   │   │   ├── 📄 ProfileHeader.tsx
│   │   │   │   │   ├── 📄 RiskSection.tsx
│   │   │   │   │   ├── 📄 Skeletons.tsx
│   │   │   │   │   ├── 📄 StatCard.tsx
│   │   │   │   │   └── 📄 StatsGrid.tsx
│   │   │   │   └── 📄 VisitorProfile.tsx
│   │   │   └── 📄 Profile.tsx
│   │   ├── 📁 assets
│   │   │   └── 🖼️ react.svg
│   │   ├── 📁 core
│   │   │   ├── 📁 api
│   │   │   │   └── 📄 auth.api.ts
│   │   │   ├── 📁 config
│   │   │   │   ├── 📄 api.ts
│   │   │   │   └── 📄 solanaWallet.ts
│   │   │   ├── 📁 hooks
│   │   │   │   ├── 📄 useMarketStats.ts
│   │   │   │   ├── 📄 usePrice.ts
│   │   │   │   ├── 📄 useRealtimeUpdates.ts
│   │   │   │   ├── 📄 useRestoreAuth.ts
│   │   │   │   ├── 📄 useWalletAuthSync.ts
│   │   │   │   └── 📄 useWalletMismatch.ts
│   │   │   ├── 📁 query
│   │   │   │   ├── 📄 authClient.ts
│   │   │   │   ├── 📄 queryKeys.ts
│   │   │   │   └── 📄 reactQuery.ts
│   │   │   ├── 📁 solana
│   │   │   │   ├── 📄 ProgramContext.ts
│   │   │   │   ├── 📄 ProgramProvider.tsx
│   │   │   │   └── 📄 useProgram.ts
│   │   │   ├── 📁 store
│   │   │   │   └── 📄 useAppStore.ts
│   │   │   └── 📄 txt
│   │   ├── 📁 features
│   │   │   ├── 📁 admin
│   │   │   │   └── 📄 useInitializeTierConfig.ts
│   │   │   ├── 📁 auth
│   │   │   │   ├── 📄 auth.guard.tsx
│   │   │   │   ├── 📄 auth.store.ts
│   │   │   │   ├── 📄 auth.types.ts
│   │   │   │   ├── 📄 useAuthLogin.ts
│   │   │   │   ├── 📄 useAuthReady.ts
│   │   │   │   ├── 📄 useAuthRefresh.ts
│   │   │   │   ├── 📄 useAuthSession.ts
│   │   │   │   └── 📄 useAutoSignIn.ts
│   │   │   ├── 📁 dashboard
│   │   │   │   ├── 📁 dashboardComponents
│   │   │   │   │   ├── 📁 PortfolioOverview
│   │   │   │   │   │   └── 📄 portfolioOverview.types.ts
│   │   │   │   │   ├── 📁 SocialFeed
│   │   │   │   │   │   ├── 📄 SocialFeed.tsx
│   │   │   │   │   │   └── 📄 socialFeed.types.ts
│   │   │   │   │   └── 📁 sidenavPages
│   │   │   │   │       ├── 📁 DashboardView
│   │   │   │   │       │   └── 📄 DashboardView.tsx
│   │   │   │   │       ├── 📁 Docs
│   │   │   │   │       │   ├── 📁 components
│   │   │   │   │       │   │   ├── 📄 ArticleCard.tsx
│   │   │   │   │       │   │   ├── 📄 ArticlesGrid.tsx
│   │   │   │   │       │   │   ├── 📄 DocsCategories.tsx
│   │   │   │   │       │   │   ├── 📄 DocsDifficulty.tsx
│   │   │   │   │       │   │   ├── 📄 DocsHeader.tsx
│   │   │   │   │       │   │   ├── 📄 DocsSearch.tsx
│   │   │   │   │       │   │   ├── 📄 DocsStats.tsx
│   │   │   │   │       │   │   ├── 📄 HelpBanner.tsx
│   │   │   │   │       │   │   └── 📄 NeedHelpSection.tsx
│   │   │   │   │       │   └── 📄 Docs.tsx
│   │   │   │   │       ├── 📁 Leaderboard
│   │   │   │   │       │   ├── 📄 Leaderboard.tsx
│   │   │   │   │       │   ├── 📄 leaderboar.types.ts
│   │   │   │   │       │   └── 📄 useLeaderboard.ts
│   │   │   │   │       ├── 📁 Livetrade
│   │   │   │   │       │   ├── 📄 ExitPositionModal.tsx
│   │   │   │   │       │   ├── 📄 LiveTrade.tsx
│   │   │   │   │       │   ├── 📄 LiveTradeSkeletons.tsx
│   │   │   │   │       │   └── 📄 useLiveTradeStore.ts
│   │   │   │   │       ├── 📁 Portfolio
│   │   │   │   │       │   ├── 📄 CopierMode.tsx
│   │   │   │   │       │   ├── 📄 MasterMode.tsx
│   │   │   │   │       │   ├── 📄 Portfolio.tsx
│   │   │   │   │       │   ├── 📄 VaultActivity.tsx
│   │   │   │   │       │   ├── 📄 portfolio.types.ts
│   │   │   │   │       │   ├── 📄 useVaultActivities.test.ts
│   │   │   │   │       │   └── 📄 useVaultActivities.ts
│   │   │   │   │       ├── 📁 Settings
│   │   │   │   │       │   ├── 📁 Components
│   │   │   │   │       │   │   └── 📄 AvatarUpload.tsx
│   │   │   │   │       │   ├── 📁 stores
│   │   │   │   │       │   │   └── 📄 settingsStore.ts
│   │   │   │   │       │   ├── 📄 Account.tsx
│   │   │   │   │       │   ├── 📄 Integrations.tsx
│   │   │   │   │       │   ├── 📄 NavItem.tsx
│   │   │   │   │       │   ├── 📄 Notifications.tsx
│   │   │   │   │       │   ├── 📄 Privacy.tsx
│   │   │   │   │       │   ├── 📄 ProfileIdentity.tsx
│   │   │   │   │       │   ├── 📄 Settings.tsx
│   │   │   │   │       │   ├── 📄 SettingsPage.tsx
│   │   │   │   │       │   ├── 📄 Sidebar.tsx
│   │   │   │   │       │   ├── 📄 Trading.tsx
│   │   │   │   │       │   ├── 📄 WalletSettings.tsx
│   │   │   │   │       │   └── 📄 types.ts
│   │   │   │   │       └── 📁 Support
│   │   │   │   │           └── 📄 Support.tsx
│   │   │   │   ├── 📄 WalletMenu.tsx
│   │   │   │   ├── 📄 dashboard.store.ts
│   │   │   │   ├── 📄 dashboard.types.ts
│   │   │   │   ├── 📄 useNavStore.ts
│   │   │   │   ├── 📄 usePortfolioOverview.ts
│   │   │   │   └── 📄 useTradingModeStore.ts
│   │   │   ├── 📁 home
│   │   │   │   ├── 📄 TopTradersTablee.tsx
│   │   │   │   ├── 📄 traders.types.ts
│   │   │   │   └── 📄 useLeaderboard.ts
│   │   │   ├── 📁 master
│   │   │   │   ├── 📄 useCopierVault.ts
│   │   │   │   ├── 📄 useMasterTier.ts
│   │   │   │   ├── 📄 useMasterVault.ts
│   │   │   │   ├── 📄 useUserVaults.ts
│   │   │   │   └── 📄 useVaultOperations.ts
│   │   │   ├── 📁 users
│   │   │   │   ├── 📄 useUserProfile.ts
│   │   │   │   └── 📄 user.types.ts
│   │   │   └── 📁 wallet
│   │   │       ├── 📄 WalletButton.tsx
│   │   │       ├── 📄 WalletPage.tsx
│   │   │       ├── 📄 WalletProviders.tsx
│   │   │       ├── 📄 useFeeEstimation.ts
│   │   │       ├── 📄 useWalletAuth.ts
│   │   │       ├── 📄 useWalletPersistSync.ts
│   │   │       ├── 📄 useWalletQuery.ts
│   │   │       ├── 📄 wallet.store.ts
│   │   │       └── 📄 wallet.types.ts
│   │   ├── 📁 idl
│   │   │   ├── ⚙️ zephyr.json
│   │   │   └── 📄 zephyr.ts
│   │   ├── 📁 shared
│   │   │   ├── 📁 Layout
│   │   │   │   └── 📄 Layout.tsx
│   │   │   ├── 📁 Modals
│   │   │   │   ├── 📁 AlertModal
│   │   │   │   │   └── 📄 RiskAlertModal.tsx
│   │   │   │   ├── 📁 CallTradeModal
│   │   │   │   │   ├── 📁 components
│   │   │   │   │   │   └── 📄 SolanaChart.tsx
│   │   │   │   │   └── 📄 CallTradeModal.tsx
│   │   │   │   ├── 📁 ClaimFeesModal
│   │   │   │   │   └── 📄 ClaimFeesModal.tsx
│   │   │   │   ├── 📁 CopyModal
│   │   │   │   │   ├── 📁 Components
│   │   │   │   │   │   ├── 📄 Card.tsx
│   │   │   │   │   │   ├── 📄 FooterButtons.tsx
│   │   │   │   │   │   └── 📄 Input.tsx
│   │   │   │   │   ├── 📁 Steps
│   │   │   │   │   │   ├── 📁 Stepone
│   │   │   │   │   │   │   ├── 📁 Component
│   │   │   │   │   │   │   │   └── 📄 OptionalProfitParameters.tsx
│   │   │   │   │   │   │   └── 📄 StepOne.tsx
│   │   │   │   │   │   ├── 📄 StepFour.tsx
│   │   │   │   │   │   ├── 📄 StepThree.tsx
│   │   │   │   │   │   └── 📄 StepTwo.tsx
│   │   │   │   │   ├── 📄 VaultFlowModal.tsx
│   │   │   │   │   └── 📄 text.txt
│   │   │   │   ├── 📁 DepositModal
│   │   │   │   │   └── 📄 DepositModal.tsx
│   │   │   │   ├── 📁 MasterVaultModal
│   │   │   │   │   ├── 📁 steps
│   │   │   │   │   │   ├── 📄 Step1HowItWorks.tsx
│   │   │   │   │   │   ├── 📄 Step2ConfigureVault.tsx
│   │   │   │   │   │   ├── 📄 Step3CreateVault.tsx
│   │   │   │   │   │   ├── 📄 Step4fundvault.tsx
│   │   │   │   │   │   └── 📄 Step5vaultlive.tsx
│   │   │   │   │   ├── 📄 Becomemastertradermodal.tsx
│   │   │   │   │   └── 📄 Mastertradingflow.tsx
│   │   │   │   ├── 📁 StopCopyModal
│   │   │   │   │   └── 📄 StopCopyModal.tsx
│   │   │   │   ├── 📁 TierConfigInitModal
│   │   │   │   │   ├── 📄 TierConfigInitModal.tsx
│   │   │   │   │   └── 📄 index.ts
│   │   │   │   ├── 📁 WithdrawModal
│   │   │   │   │   └── 📄 WithdrawModal.tsx
│   │   │   │   ├── 📁 walletModal
│   │   │   │   │   └── 📄 CustomWalletModal.tsx
│   │   │   │   ├── 📄 index.ts
│   │   │   │   └── 📄 modal.types.ts
│   │   │   ├── 📁 Navigation
│   │   │   │   ├── 📄 Footer.tsx
│   │   │   │   ├── 📄 MobileBottomNav.tsx
│   │   │   │   ├── 📄 MobileSideNav.tsx
│   │   │   │   └── 📄 Navbar.tsx
│   │   │   ├── 📁 components
│   │   │   │   ├── 📄 ErrorBoundary.tsx
│   │   │   │   ├── 📄 Loader.tsx
│   │   │   │   ├── 📄 NotificationPanel.tsx
│   │   │   │   ├── 📄 RequireWallet.tsx
│   │   │   │   └── 📄 StateScreen.tsx
│   │   │   ├── 📁 hooks
│   │   │   │   ├── 📄 useDebounce.ts
│   │   │   │   └── 📄 usePagination.ts
│   │   │   ├── 📄 Loader.tsx
│   │   │   └── 📄 realbackendLog.txt
│   │   ├── 📁 tests
│   │   │   └── 📄 setup.ts
│   │   ├── 📁 types
│   │   │   └── 📄 global.d.ts
│   │   ├── 📁 utils
│   │   │   ├── 📄 Gettiter.ts
│   │   │   ├── 📄 MasterVaultBackendResponse.ts
│   │   │   ├── 📄 ScrollToTop.tsx
│   │   │   ├── 📄 Tags.ts
│   │   │   ├── 📄 currencyHelpers.ts
│   │   │   ├── 📄 dateHelpers.ts
│   │   │   ├── 📄 encoding.ts
│   │   │   └── 📄 useDashboardUser.ts
│   │   ├── 📄 App.tsx
│   │   ├── 🎨 index.css
│   │   ├── 📄 main.tsx
│   │   └── 📄 vite-env.d.ts
│   ├── ⚙️ .gitignore
│   ├── 📝 IMPLEMENTATION_CHECKLIST.md
│   ├── 📝 README.md
│   ├── 📝 TIERCONFIG_QUICKSTART.md
│   ├── 📝 TIERCONFIG_SETUP.md
│   ├── 📄 Web3_notes.txt
│   ├── 📘 Zephyr_8_Week_Frontend_Daily_Plan_Wallet_Explicit.docx
│   ├── 📄 eslint.config.js
│   ├── 🌐 index.html
│   ├── ⚙️ package-lock.json
│   ├── ⚙️ package.json
│   ├── 📄 postcss.config.js
│   ├── 📄 tailwind.config.js
│   ├── 🌐 test.html
│   ├── ⚙️ tsconfig.app.json
│   ├── ⚙️ tsconfig.json
│   ├── ⚙️ tsconfig.node.json
│   ├── 📄 tsconfig.tsbuildinfo
│   ├── ⚙️ vercel.json
│   ├── 📄 vite.config.ts
│   └── 📄 vitest.config.ts
├── 📁 zephyr_program
│   ├── 📁 .github
│   │   └── 📁 workflows
│   │       └── ⚙️ ci.yml
│   ├── 📁 migrations
│   │   └── 📄 deploy.ts
│   ├── 📁 programs
│   │   └── 📁 zephyr
│   │       ├── 📁 src
│   │       │   ├── 📁 instructions
│   │       │   │   ├── 🦀 accept_authority.rs
│   │       │   │   ├── 🦀 approve_tier_downgrade.rs
│   │       │   │   ├── 🦀 call_trade.rs
│   │       │   │   ├── 🦀 cancel_authority_transfer.rs
│   │       │   │   ├── 🦀 claim_fees.rs
│   │       │   │   ├── 🦀 close_copier_vault.rs
│   │       │   │   ├── 🦀 copier_status.rs
│   │       │   │   ├── 🦀 deposit.rs
│   │       │   │   ├── 🦀 deposit_master.rs
│   │       │   │   ├── 🦀 emergency_override.rs
│   │       │   │   ├── 🦀 emergency_pause_protocol.rs
│   │       │   │   ├── 🦀 emergency_withdraw.rs
│   │       │   │   ├── 🦀 events.rs
│   │       │   │   ├── 🦀 initialize_config.rs
│   │       │   │   ├── 🦀 initialize_copier_vault.rs
│   │       │   │   ├── 🦀 initialize_governance_config.rs
│   │       │   │   ├── 🦀 initialize_master_vault.rs
│   │       │   │   ├── 🦀 initialize_risk_config.rs
│   │       │   │   ├── 🦀 initialize_tier_config.rs
│   │       │   │   ├── 🦀 master_status.rs
│   │       │   │   ├── 🦀 mirror_trade.rs
│   │       │   │   ├── 🦀 mod.rs
│   │       │   │   ├── 🦀 pause_copying.rs
│   │       │   │   ├── 🦀 set_verified_flags.rs
│   │       │   │   ├── 🦀 transfer_authority.rs
│   │       │   │   ├── 🦀 trigger_profit_take.rs
│   │       │   │   ├── 🦀 trigger_stop_loss.rs
│   │       │   │   ├── 🦀 update_config.rs
│   │       │   │   ├── 🦀 update_fee_wallet.rs
│   │       │   │   ├── 🦀 update_governance_config.rs
│   │       │   │   ├── 🦀 update_risk_config.rs
│   │       │   │   ├── 🦀 update_risk_params.rs
│   │       │   │   ├── 🦀 update_tier_config.rs
│   │       │   │   ├── 🦀 withdraw.rs
│   │       │   │   └── 🦀 withdraw_master.rs
│   │       │   ├── 📁 state
│   │       │   │   ├── 🦀 config.rs
│   │       │   │   ├── 🦀 copier_vault.rs
│   │       │   │   ├── 🦀 governance_config.rs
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
├── 📝 AGENTS.md
├── 📝 Gemini.md
├── 📝 README.md
├── 📝 TIERCONFIG_IMPLEMENTATION_GUIDE.md
├── 📝 codebase_file_structure.md
├── ⚙️ package-lock.json
├── ⚙️ package.json
└── 📝 zephyr_tracker.md
```

---
