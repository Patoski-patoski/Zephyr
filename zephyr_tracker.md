# 🚀 ZEPHYR PROJECT TRACKER

**Developer:** Okafor Patrick C.  
**Client:** Zephyr Limited (Paul Gift Eleojo)  
**Duration:** Jan 14, 2025 → May 12, 2025  
**Total Fee:** ₦2,100,000

---

## 💰 PAYMENT TRACKER

| Milestone | Amount | Status | Due Date | Paid Date |

|-----------|--------|--------|----------|-----------|
| Upfront (40%) | ₦840,000 | ✅ PAID | Jan 14, 2025 | Jan 14, 2025 |
| Milestone 2 (20%) | ₦420,000 | ⏳ PENDING | Mar 12, 2025 | - |
| Milestone 3 (20%) | ₦420,000 | ⏳ PENDING | Apr 12, 2025 | - |
| Milestone 4 (20%) | ₦420,000 | ⏳ PENDING | May 12, 2025 | - |
| **TOTAL PAID** | **₦840,000** | - | - | - |
| **REMAINING** | **₦1,260,000** | - | - | - |

---

## 📅 MILESTONE OVERVIEW

### 🟢 MILESTONE 1: Foundation & Core Architecture

**Status:** 🔄 IN PROGRESS  
**Payment:** ✅ PAID (₦840,000)  
**Deadline:** Feb 12, 2025 (4 weeks)  
**Days Remaining:** 15 days

### 🔵 MILESTONE 2: Copy Trading Engine

**Status:** ⏳ NOT STARTED  
**Payment:** ⏳ PENDING (₦420,000)  
**Deadline:** Mar 12, 2025  
**Start Date:** Feb 13, 2025

### 🟡 MILESTONE 3: Analytics & Social Features

**Status:** ⏳ NOT STARTED  
**Payment:** ⏳ PENDING (₦420,000)  
**Deadline:** Apr 12, 2025  
**Start Date:** Mar 13, 2025

### 🟣 MILESTONE 4: Mainnet Deployment

**Status:** ⏳ NOT STARTED  
**Payment:** ⏳ PENDING (₦420,000)  
**Deadline:** May 12, 2025  
**Start Date:** Apr 13, 2025

---

## 📋 MONTH 1: FOUNDATION (Jan 14 - Feb 12)

### Week 1: Jan 14-20 (Smart Contract Setup)

**Focus:** Anchor/Rust Smart Contracts

#### 🎯 Tasks

- [x] **Setup Development Environment**
  - [x] Install Rust, Anchor CLI, Solana CLI
  - [x] Configure Solana devnet connection
  - [x] Set up local validator (optional but helpful)
  - [x] Create GitHub repo and initial commit
  - **Est. Time:** 4 hours
  - **Blocker?** ❌ None

- [x] **Vault Program Architecture**
  - [x] Design Vault struct (copier, master, balance, risk params)
  - [x] Design VaultConfig struct
  - [x] Plan PDA derivation strategy
  - **Est. Time:** 6 hours
  - **Blocker?** ❌ None

- [x] **Initialize Vault Instruction**
  - [x] Build `initialize_vault()` function
  - [x] Implement PDA creation logic
  - [x] Add account validation
  - [x] Write unit tests
  - **Est. Time:** 12 hours
  - **Blocker?** ⚠️ Anchor learning curve

- [x] **Deposit Function**
  - [x] Build `deposit()` instruction
  - [x] Handle SOL transfers
  - [x] Handle SPL token transfers (USDC)
  - [x] Update vault balance tracking
  - [x] Write tests
  - **Est. Time:** 10 hours
  - **Blocker?** ⚠️ SPL token handling

- [x] **Withdraw Function**
  - [x] Build `withdraw()` instruction
  - [x] Add withdrawal validation (can't withdraw more than balance)
  - [x] Handle SOL and token withdrawals
  - [x] Write tests
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

**Week 1 Goals:**

- ✅ Vault program compiles
- ✅ Can create vault on devnet
- ✅ Can deposit/withdraw on devnet

---

### Week 2: Jan 21-27 (Backend Foundation)

**Focus:** Node.js Backend + Database

#### 🎯 Tasks_1

- [x] **Project Setup**

  - [x] Initialize Node.js + TypeScript project
  - [x] Set up Express.js
  - [x] Configure PostgreSQL database
  - [x] Set up Prisma/TypeORM
  - [x] Create .env configuration
  - **Est. Time:** 4 hours
  - **Blocker?** ❌ None

- [x] **Database Schema Design**
  - [x] Users table (wallet_address, display_name, bio, avatar)
  - [x] Vaults table (id, copier_id, master_id, balance, risk_params)
  - [x] Trades table (vault_id, token, amount, type, timestamp)
  - [x] Create migrations
  - [x] Seed test data
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [x] **Authentication System**
  - [x] Wallet signature verification
  - [x] JWT token generation
  - [x] Auth middleware
  - [x] Test with Phantom wallet
  - **Est. Time:** 10 hours
  - **Blocker?** ⚠️ Wallet adapter integration

- [x] **User Profile Endpoints**
  - [x] `POST /api/auth/login` (wallet signature)
  - [x] `GET /api/users/:address` (get profile)
  - [x] `PUT /api/users/:address` (update profile)
  - [x] `GET /api/users/:address/vaults` (get user's vaults)
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [x] **Vault Endpoints (Basic)**
  - [x] `POST /api/vaults` (create vault - calls smart contract)
  - [x] `GET /api/vaults/:id` (get vault details)
  - [x] `GET /api/vaults/:id/balance` (get current balance)
  - **Est. Time:** 10 hours
  - **Blocker?** ⚠️ Smart contract interaction

**Week 2 Goals:**

- ✅ API server running
- ✅ Database connected
- ✅ Can authenticate with wallet
- ✅ Basic CRUD endpoints work

---

### Week 3: Jan 28 - Feb 3 (Blockchain Indexer)

**Focus:** Solana Transaction Monitoring

#### 🎯 Tasks_2

- [x] **Solana RPC Setup**

  - [x] Configure Solana official RPC endpoint in backend
  - [x] Test connection to devnet
  - [x] Set up WebSocket subscription for real-time monitoring
  - **Est. Time:** 2 hours
  - **Blocker?** ❌ None

- [x] **Transaction Listener Service**
  - [x] Create `SolanaIndexer` class
  - [x] Subscribe to wallet addresses
  - [x] Parse transaction logs
  - [x] Extract relevant data (swaps, transfers)
  - **Est. Time:** 12 hours
  - **Blocker?** ⚠️ Understanding Solana transaction structure

- [x] **Vault Tracking System**
  - [x] Store master trader vault addresses (PDAs)
  - [x] Track copier vault addresses (PDAs)
  - [x] Build mapping: master vault → list of copier vaults
  - [x] Update database schema to include vault PDAs
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [x] **Event Listener Foundation**
  - [x] Detect when vault is created
  - [x] Detect when deposit happens
  - [x] Detect when withdrawal happens
  - [x] Detect when trade is executed from Master Execution Vault
  - [x] Store events in database
  - **Est. Time:** 12 hours
  - **Blocker?** ❌ None

- [x] **Basic Monitoring Dashboard**
  - [x] Log all detected transactions
  - [x] Simple web UI to view logs (optional but helpful)
  - [x] Test with test vaults
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

**Week 3 Goals:**

- ✅ Can monitor vault addresses
- ✅ Can detect vault transactions
- ✅ Events stored in database

---

### 🆕 Week 3.5: Feb 4-6 (Master Execution Vault Implementation)

**Focus:** Critical Architecture - Master Execution Vault Model

#### 🎯 Tasks_2B (NEW - CRITICAL FOR MILESTONE 2)

- [x] **Master Execution Vault Smart Contract**

  - [x] Design Master Execution Vault struct
  - [x] Implement PDA derivation (one per master trader)
  - [x] Build `initialize_master_vault()` instruction
  - [x] Ensure vault has no exportable private key
  - [x] Link master wallet to Master Execution Vault
  - [x] Write unit tests
  - **Est. Time:** 14 hours
  - **Blocker?** ⚠️ Complex PDA logic
  - **WHY CRITICAL:** Without this, masters can bypass fees by trading from wallets

- [x] **Trade Execution Intent System**
  - [x] Build `call_trade()` instruction that accepts signed intent from master wallet
  - [x] Validate master wallet ownership
  - [x] Validate master has permission to execute via vault
  - [x] Reject any wallet-originated trades on-chain
  - [x] Write tests for rejection logic
  - **Est. Time:** 10 hours
  - **Blocker?** ⚠️ Signature verification
  - **WHY CRITICAL:** Enforces all trades go through vault

- [x] **Update Copier Vault Logic**
  - [x] Modify copier vault to store linked Master Execution Vault address
  - [x] Add validation: copier vault only listens to Master Execution Vault
  - [x] Add logic to ignore wallet-level trades
  - [x] Update database schema to include master_execution_vault_address
  - [x] Write tests
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None
  - **WHY CRITICAL:** Ensures copiers only mirror vault trades

- [x] **Fee Enforcement Logic**
  - [x] Build fee calculation in smart contract
  - [x] Implement success fee collection (% of profit)
  - [x] Implement volume fee collection (% of trade volume)
  - [x] Store fee configuration in Master Execution Vault
  - [x] Write tests for fee scenarios
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None
  - **WHY CRITICAL:** Revenue model depends on this

**Week 3.5 Goals:**

- ✅ Master Execution Vault deployed on devnet
- ✅ Can execute trades via vault (not wallet)
- ✅ Copier vaults linked to Master Execution Vault
- ✅ Fees are enforced on-chain

**⚠️ IMPORTANT NOTE:**  
This week is CRITICAL. Without Master Execution Vault, the entire copy trading model will fail because:

1. Masters can bypass fees by trading from wallets
2. No on-chain enforcement of revenue split
3. Copiers won't know which trades to mirror
4. Institutional investors will reject the architecture

---

### Week 4: Feb 7-10 (Integration & Testing)

**Focus:** Connect Everything + Demo

#### 🎯 Tasks_3

- [x] **Smart Contract ↔ Backend Integration**
  - [x] Create Master Execution Vault via API call
  - [x] Link copier vault to Master Execution Vault via API
  - [x] Execute test trade via Master Execution Vault
  - [ ] Verify copier vault mirrors trade
  - [x] Verify on-chain data matches database
  - **Est. Time:** 12 hours
  - **Blocker?** ⚠️ Transaction signing

- [x] **API Documentation**
  - [x] Set up Swagger/Postman collection
  - [x] Document all endpoints (including new vault endpoints)
  - [x] Add example requests/responses
  - [x] Document Master Execution Vault flow
  - [x] Share with client/frontend team
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [ ] **Testing & Bug Fixes**
  - [x] End-to-end test: Create Master Execution Vault → link copier → execute trade → verify mirror
  - [ ] Test fee enforcement
  - [x] Test trade rejection from wallet
  - [ ] Test with multiple copiers
  - [x] Fix any bugs found
  - [x] Edge case testing
  - **Est. Time:** 16 hours
  - **Blocker?** ❌ None

- [ ] **Demo Video Creation**
  - [ ] Record screen showing:
    - Master Execution Vault creation on devnet
    - Copier vault linking to Master Execution Vault
    - Master executes trade via vault
    - Copier vault mirrors trade automatically
    - Fees collected on-chain
    - Wallet trade rejection
    - Show Solana Explorer links
  - [ ] Edit and upload (YouTube/Loom)
  - **Est. Time:** 4 hours
  - **Blocker?** ❌ None

- [x] **Git Repository Cleanup**
  - [x] Write comprehensive README
  - [x] Add Master Execution Vault documentation
  - [x] Add setup instructions
  - [x] Document environment variables
  - [x] Clean up code comments
  - [x] Push final version
  - **Est. Time:** 5 hours
  - **Blocker?** ❌ None

- [x] **Milestone 1 Submission**
  - [x] Email client with:
    - Demo video link
    - GitHub repo access
    - API documentation
    - Devnet program ID
    - Master Execution Vault architecture explanation
    - Request written approval
  - **Est. Time:** 2 hours
  - **Blocker?** ❌ None

**Week 4 Goals:**

- ✅ All Milestone 1 acceptance criteria met
- ✅ Master Execution Vault model proven
- ✅ Demo video submitted
- ✅ Awaiting client approval

---

## 🆕 NEW ARCHITECTURAL REQUIREMENTS (Added Feb 2026)

### **Core Config PDAs to Implement**

Based on new requirements from client, Zephyr will use **5 Config PDAs**:

| Config PDA | Purpose | When to Implement |
| ------------ | --------- | ------------------- |
| **FeeConfig** | Fee percentages, fee wallet addresses | **M2 Week 5** |
| **RiskConfig** | Protocol-wide risk caps (max drawdown, max trade size) | **M2 Week 7** |
| **TierConfig** | Trader progression thresholds (follower counts, volume tiers) | **M3 Week 9** |
| **ExecutionConfig** | Jupiter routing, slippage defaults | **M2 Week 6** |
| **GovernanceConfig** | Admin authority, emergency pause powers | **M4 Week 13** |

### **Key Principles**

1. ✅ **Rules in code, numbers in Config PDAs**
2. ✅ **Config PDAs are on-chain and transparent**
3. ✅ **Only governed authorities can modify**
4. ✅ **Fee wallet can start simple, migrate to multisig later**
5. ✅ **Core protocol logic remains immutable**

---

## 📋 MILESTONE 2: COPY TRADING ENGINE (Feb 13 - Mar 12)

### 🆕 **Updated with Config PDA Requirements**

### Week 5: Feb 11-17 (Observer Pattern & FeeConfig PDA)

**Focus:** Trade Mirroring System + Fee Configuration

#### 🎯 Tasks_4 (Updated)

- [x] **🆕 Config PDA Implementation (NEW - CRITICAL)**
  - [ ] Design `Config` account structure

    ```rust
    #[account]
    pub struct Config {
        pub platform_fee_bps: u16,      // Platform cut (e.g., 2000 = 20%)
        pub success_fee_bps: u16,        // Master trader fee (e.g., 8000 = 80%)
        pub fee_wallet: Pubkey,          // Where fees go (simple wallet → multisig later)
        pub authority: Pubkey,           // Who can update (founder → DAO later)
        pub bump: u8,
    }
    ```

  - [x] Build `initialize_fee_config()` instruction
  - [x] Build `update_fee_config()` instruction (authority-only)
  - [x] Build `update_fee_wallet()` instruction (for multisig migration)
  - [x] Derive Config PDA: `["config"]`
  - [x] Write tests for config updates
  - [x] Document fee wallet migration strategy
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None
  - **WHY CRITICAL:** Enables fee flexibility without redeployment

- [x] **Update Master Execution Vault to Read FeeConfig**
  - [x] Modify `initialize_master_vault()` to accept FeeConfig account
  - [x] Remove hard-coded fee percentages from MasterExecutionVault
  - [x] Read fee percentages from FeeConfig PDA at runtime
  - [x] Add FeeConfig validation in call_trade
  - [x] Write integration tests
  - **Est. Time:** 6 hours
  - **Blocker?** ⚠️ Requires FeeConfig PDA complete

### Week 5: Observer Pattern & Position State Machine (Current Week)

**Dates:** Feb 11-17, 2026  
**Focus:** Foundation for multi-asset tracking and position lifecycle

#### Core Tasks

- [x] **Observer Pattern Design**
  - [ ] Event listener architecture for master vault trades
  - [ ] Event emission on master trade execution
  - [ ] Copier vault subscription model (PDA derivation)
  - [ ] Event propagation mechanism (CPI or indexer-based)

#### NEW: Multi-Asset Position Tracking Foundation

- [x] **Position State Machine Implementation**
  - [x] Define `PositionState` enum (Open, PartiallyClosed, FullyClosed, Cooldown)
  - [x] Implement state transition logic
  - [x] State validation functions
  - [ ] Unit tests for all state transitions

- [x] **Multi-Asset Architecture Design**
  - [x] Design HashMap<Pubkey, PositionData> or equivalent structure
  - [x] Define `PositionData` struct (entry_price, size, state, realized_profit)
  - [x] Storage efficiency analysis (Solana account size limits)
  - [x] Compute budget estimation for multi-asset operations

- [x] **Position ID & Entry Price Management**
  - [x] Position ID counter implementation
  - [x] Entry price tracking per position
  - [x] Weighted average entry price calculation (for partial fills)
  - [x] Unit tests for price calculations

#### Vault Struct Additions

```rust
// CopierVault new fields
pub position_id: u64
pub position_state: PositionState
pub entry_price: u64
pub size: u64
pub realized_profit: u64
pub copy_active: bool
pub allow_reentry_after_full_exit: bool

// Multi-asset tracking (design decision needed)
pub positions: HashMap<Pubkey, PositionData>  // OR separate account
```

#### Deliverables

- [ ] Observer pattern implementation (event-driven or indexer-based)
- [ ] Position state machine with all transitions
- [ ] Multi-asset tracking architecture (design document + POC)
- [ ] Unit tests for position state management
- [ ] **Client Demo:** Show position state transitions working

**Checkpoint:** February 17, 2026

- Demo basic observer pattern
- Show position state machine working
- Present multi-asset tracking design approach

---

### Week 6: Jupiter Integration + Oracle + Profit-Taking (HEAVY WEEK)

**Dates:** Feb 18-24, 2026  
**Focus:** Oracle integration, profit-taking automation, and swap execution

#### Week 6 Core Tasks

- [x] **Jupiter Swap Integration**
  - [x] Jupiter V6 API integration
  - [x] CPI to Jupiter program
  - [x] Quote fetching and route optimization
  - [x] Transaction construction

#### NEW: Oracle Integration (Pyth/Switchboard)

- [x] **Oracle Price Feed Integration**
  - [x] Pyth Network CPI implementation
  - [x] Switchboard CPI implementation (backup oracle)
  - [x] Price validation logic (confidence intervals)
  - [x] Stale price detection (timestamp checks)
  - [x] Unit tests for oracle integration

- [ ] **Price Risk Management**
  - [ ] Slippage tolerance enforcement
  - [ ] Max slippage per copier configuration
  - [ ] Price drift detection
  - [ ] Confidence interval validation

#### NEW: Profit-Taking Smart Contract

- [ ] **Automated Profit-Taking Logic**
  - [ ] `take_profit_trigger_bps` field (u16)
  - [ ] `take_profit_sell_bps` field (u16)
  - [ ] `profit_taken` flag (bool)
  - [ ] Profit calculation (entry_price vs oracle_price)
  - [ ] `trigger_profit_take()` instruction implementation

- [x] **Execution Flow**
  - [x] Oracle price fetch
  - [x] Profit % calculation (basis points)
  - [x] Threshold check logic
  - [x] Partial sell execution via Jupiter CPI
  - [x] Success fee application
  - [x] State update (profit_taken = true)

#### NEW: Partial Fill Handling

- [x] **Jupiter Partial Fill Logic**
  - [x] Read actual filled amount from Jupiter response
  - [x] Update vault state based on filled size (not requested size)
  - [x] Partial fill retry logic (safe and deterministic)
  - [x] Edge case handling (99% fill, 0% fill)
  - [x] Unit tests for partial fill scenarios

#### Copier Vault Struct Additions

```rust
// Profit-taking fields
pub take_profit_trigger_bps: u16   // e.g., 10000 = 100%
pub take_profit_sell_bps: u16      // e.g., 5000 = 50%
pub profit_taken: bool             // prevents re-trigger per position
```

---

## 📐 ARCHITECTURE DECISIONS (Added Week 6)

### Position Lifecycle & Profit-Taken Flag

**Decision:** `profit_taken = true` blocks BOTH profit-take and stop-loss triggers.

**Rationale:**

- Keeps state machine simple and deterministic
- Prevents accidental double-automation
- No race conditions between competing triggers
- Users retain full manual control via `call_trade`

**Reset Behavior:**

- Auto-resets when position fully exits and new position opened
- Not manually resettable (by design)
- New `position_id` indicates fresh position

**Stop-Loss Integration (Week 7):**

- Stop-loss checks same `profit_taken` flag
- First trigger to hit (profit-take OR stop-loss) wins
- Sets `profit_taken = true`
- Blocks the other trigger until position is reset

**Tests:**

- ✅ `profit_taken` blocks second profit-take trigger
- ✅ Position resets on re-entry (`position_id` increments)
- ⏳ (Week 7) Stop-loss respects `profit_taken` flag

---

### Fee Collection Strategy

**Decision:** Fees collected on-chain in `trigger_profit_take()` instruction.

**Implementation:**

- Read `FeeConfig` PDA for `success_fee_bps`
- Calculate fees: `realized_profit * (success_fee_bps / 10000)`
- Store in `vault.total_fees_earned` (cumulative)
- Transfer to `config.fee_wallet` (via account transfer or CPI)

**Fee Wallet Migration:**

- Can update `config.fee_wallet` via `update_fee_config()` (authority-only)
- Enables: simple wallet → multisig → DAO progression

**Tests:**

- ✅ Fees calculated correctly from config
- ✅ Fees accumulated in vault state
- ✅ Authority can update fee wallet
- ✅ Non-authority rejected

---

### High-Water Mark (HWM) Usage

**Purpose:** Track maximum cumulative profit for performance fee calculations.

**Behavior:**

- Increases when `total_realized_profit` exceeds previous HWM
- Never decreases (even if position goes negative)
- Used to calculate "new profit only" = current - HWM

**Implementation:**

```rust
if vault.total_realized_profit > vault.high_water_mark {
    vault.high_water_mark = vault.total_realized_profit;
}
let new_profit_only = vault.total_realized_profit
    .saturating_sub(vault.high_water_mark);
let performance_fees = (new_profit_only * success_fee_bps) / 10000;
```

**Tests:**

- ✅ Increases on new profit highs
- ✅ Stays constant on losses
- ✅ Correctly calculates performance fees

---

### Oracle Divergence Validation

**Decision:** Validate Pyth and Switchboard prices agree within 5% (500 bps).

**Why:**

- If oracles disagree significantly, don't execute trade
- Protects against oracle compromise or data stale-ness
- Uses average price if within threshold

**Implementation:**

```rust
divergence_bps = (abs(pyth - switchboard) / average) * 10_000
if divergence_bps > max_divergence_bps {
    return Err(OracleDisagreement)
}
```

**Tests:**

- ✅ Accepts prices within 5% divergence
- ✅ Rejects prices beyond 5% divergence
- ✅ Returns average price on success
- ✅ Rejects zero prices

---

## 📊 Week 6 Completion Summary

| Component | Status | Tests | Docs |
| ----------- | -------- | ------- | ------ |
| Profit-take trigger | ✅ Done | 15+ | ✅ |
| Fee collection | ✅ Done | 6+ | ✅ |
| High-water mark | ✅ Done | 2+ | ✅ |
| Oracle divergence | ✅ Done | 4+ | ✅ |
| Position lifecycle | ✅ Done | — | ✅ |

---

### week 6 Deliverables

- [x] Full Jupiter integration with swap execution
- [x] Pyth + Switchboard oracle integration
- [x] Profit-taking automation (single threshold)
- [x] Partial fill handling with state reconciliation
- [x] Unit tests for all oracle and profit-taking scenarios
- [ ] **Client Demo:** Show profit-taking triggered at +100%, executing 50% sell (optional; code complete)

**Week 6 status:** ✅ **Code complete.** All program and backend deliverables for Jupiter, oracle, and profit-taking are done. Only remaining item is the optional client demo. Ready to start Week 7.

**Checkpoint:** February 24, 2026

- Demo oracle price feed working
- Show profit-taking trigger executing
- Explain partial fill handling approach

---

### Week 7: Feb 25 - Mar 3 (Risk Management + RiskConfig PDA)

**Focus:** Risk Parameters & Safety + Protocol-Level Risk Caps

**Kickoff:** Week 6 code is complete; start here with RiskConfig PDA, then vault validation and risk parameter system.

#### 🎯 Tasks_6 (Updated)

- [x] **RiskConfig PDA Implementation (NEW - CRITICAL)** ✅
  - [x] Design `RiskConfig` account structure (`state/risk_config.rs`)
  - [x] Build `initialize_risk_config()` instruction
  - [x] Build `update_risk_config()` instruction (authority-only)
  - [x] Build `emergency_override()` instruction (admin-only)
  - [x] Derive RiskConfig PDA: `["risk_config"]`
  - [x] Unit tests for RiskConfig
  - **Deploy order:** Initialize RiskConfig before first copier vault

- [x] **Update Vault Initialization to Validate Against RiskConfig** ✅
  - [x] Modify `initialize_copier_vault()` to accept RiskConfig account
  - [x] Validate user's max_drawdown_pct ≤ RiskConfig.max_drawdown_cap_pct
  - [x] Validate user's max_trade_size_pct ≤ RiskConfig.max_trade_size_cap_pct
  - [x] Validate user's max_loss_pct ≥ RiskConfig.min_stop_loss_pct
  - [x] Validate first deposit amount ≥ RiskConfig.min_vault_deposit_lamports (in `deposit`)
  - [x] Return descriptive errors (RiskExceedsCap, DepositBelowMinimum)

- [x] **Risk Parameter System (Vault-Level)**
  - [x] Implement max position size per trade (enforced against RiskConfig caps)
  - [x] Implement max daily loss limit
  - [x] Implement stop-loss triggers
  - [x] Implement take-profit triggers
  - **Est. Time:** 14 hours
  - **Blocker?** ❌ None

- [x] **Position Sizing Algorithm**
  - [x] Fixed percentage allocation
  - [x] Kelly Criterion implementation
  - [x] Dynamic position sizing based on volatility
  - [x] Validate all sizing against RiskConfig caps
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

- [x] **Emergency Stop System**
  - [x] Build `pause_copying()` instruction
  - [x] Build `emergency_withdraw()` instruction
  - [x] Read RiskConfig.emergency_risk_override flag
  - [x] Add admin override capability
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [x] **Risk API Endpoints**
  - [x] `PUT /api/vaults/:id/risk-params` (update risk settings)
  - [x] `POST /api/vaults/:id/pause` (pause copying)
  - [x] `POST /api/vaults/:id/resume` (resume copying)
  - [ ] `GET /api/vaults/:id/risk-metrics` (current risk exposure)
  - [ ] `GET /api/config/risk` (get protocol-level risk caps from RiskConfig)
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

**Week 7 Goals (Updated):**

- ✅ RiskConfig PDA deployed and enforcing caps
- ✅ Risk management implemented at vault level
- ✅ Protocol-level safety rails in place
- ✅ Can pause/resume copying
- ✅ Safety limits enforced globally

---

### Week 8: Mar 4-10 (Testing & Milestone 2 Submission)

**Focus:** Comprehensive Testing + Demo

#### 🎯 Tasks_7 (Updated)

- [ ] **Config PDA Testing**
  - [ ] Test FeeConfig updates (fee percentages, wallet migration)
  - [ ] Test ExecutionConfig updates (slippage changes, Jupiter disable/enable)
  - [ ] Test RiskConfig updates (cap changes, emergency override)
  - [ ] Test authority enforcement (non-authority cannot update)
  - [ ] Test fee wallet migration flow (simple → multisig)
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [ ] **End-to-End Integration Testing**
  - [ ] Test full flow: master trade → copier mirror → fee collection → fee wallet
  - [ ] Verify fees read from FeeConfig (not hard-coded)
  - [ ] Verify risk caps enforced from RiskConfig
  - [ ] Test with 10+ concurrent copiers
  - [ ] Test with high-frequency trades
  - [ ] Load testing
  - **Est. Time:** 16 hours
  - **Blocker?** ❌ None

- [ ] **Edge Case Testing**
  - [ ] Insufficient balance scenarios
  - [ ] Network failures
  - [ ] Concurrent trades
  - [ ] Extreme slippage
  - [ ] Config PDA read failures
  - [ ] Fee wallet migration mid-trade
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

- [ ] **Bug Fixes**
  - [ ] Fix all critical bugs
  - [ ] Fix high-priority bugs
  - [ ] Document known minor issues
  - **Est. Time:** 12 hours
  - **Blocker?** ❌ None

- [ ] **Milestone 2 Demo Video**
  - [ ] Record comprehensive demo showing:
    - Master executes trade via Master Execution Vault
    - Multiple copiers mirror trade via their vaults
    - **Fee collection in action (fees sent to FeeConfig.fee_wallet)**
    - Risk management in action (RiskConfig caps enforced)
    - ExecutionConfig slippage controls working
    - Emergency pause feature
    - **Fee wallet update demonstration (simple → new address)**
  - [ ] Edit and upload
  - **Est. Time:** 4 hours
  - **Blocker?** ❌ None

- [ ] **Documentation Update**
  - [ ] Update README with Milestone 2 features
  - [ ] Document copy trading flow
  - [ ] Document Config PDA architecture
  - [ ] Document fee collection mechanism
  - [ ] Document risk management (vault-level vs protocol-level)
  - [ ] Document fee structure and wallet migration strategy
  - [ ] Document how to update Config PDAs
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [ ] **Milestone 2 Submission**
  - [ ] Email client with deliverables
  - [ ] Highlight Config PDA implementation
  - [ ] Explain fee wallet migration capability
  - [ ] Request approval
  - [ ] Request payment (₦420,000)
  - **Est. Time:** 2 hours
  - **Blocker?** ❌ None

**Week 8 Goals (Updated):**

- ✅ Copy trading engine complete
- ✅ **Config PDA architecture fully implemented (FeeConfig, RiskConfig, ExecutionConfig)**
- ✅ **Fee collection working end-to-end**
- ✅ Fee wallet migration capability proven
- ✅ All tests passing
- ✅ Milestone 2 submitted
- ✅ ₦420k payment requested

---

## 📋 MILESTONE 3: ANALYTICS & SOCIAL FEATURES (Mar 13 - Apr 12)

### 🆕 **Updated with TierConfig PDA**

### Week 9: Mar 11-17 (Performance Analytics + TierConfig PDA)

**Focus:** Master Trader Metrics + Trader Progression System

> ⚠️ **UPDATED (Mar 2026):** TierConfig structure revised per PM requirements.
> New 5-tier system replaces the original 4-tier design. Revenue splits now
> range from 80/20 up to 95/5. See updated `TierConfig` struct and
> tier thresholds below.

#### 🎯 Tasks_8 (Updated)

- [ ] **🆕 TierConfig PDA Implementation (UPDATED)**
  - [ ] Design `TierConfig` account structure with 5 tiers + revenue splits:

    ```rust
    #[account]
    pub struct TierConfig {
        // ── Tier 1: Community Trader (80% / 20%) ──────────────────────
        pub community_min_trades: u32,           // 20 closed trades
        pub community_min_volume_usd: u64,       // $50,000 cumulative volume
        pub community_min_activity_days: u16,    // 30-day minimum activity
        pub community_min_win_rate_bps: u16,     // 5000 (≥ 50%)
        pub community_max_drawdown_bps: u16,     // 3500 (≤ 35%)
        pub community_min_copiers: u32,          // 1 active copier
        pub community_trader_fee_bps: u16,       // 8000 (80% to trader)

        // ── Tier 2: Rising Trader (85% / 15%) ─────────────────────────
        pub rising_min_trades: u32,              // 100 closed trades
        pub rising_min_volume_usd: u64,          // $300,000 cumulative volume
        pub rising_min_track_record_days: u16,   // 60-day verified track record
        pub rising_min_win_rate_bps: u16,        // 5500 (≥ 55%)
        pub rising_max_drawdown_bps: u16,        // 2500 (≤ 25%)
        pub rising_min_aum_usd: u64,             // $50,000 average rolling AUM
        pub rising_min_copier_retention_bps: u16,// 6000 (≥ 60% retention)
        pub rising_trader_fee_bps: u16,          // 8500 (85% to trader)

        // ── Tier 3: Verified Alpha (90% / 10%) ────────────────────────
        pub verified_min_trades: u32,            // 250 closed trades
        pub verified_min_volume_usd: u64,        // $1,000,000 cumulative volume
        pub verified_min_track_record_days: u16, // 90-day performance history
        pub verified_min_win_rate_bps: u16,      // 5800 (≥ 58%)
        pub verified_max_drawdown_bps: u16,      // 2000 (≤ 20%)
        pub verified_min_aum_usd: u64,           // $250,000 average rolling AUM
        pub verified_min_copiers: u32,           // 20 active copiers
        pub verified_trader_fee_bps: u16,        // 9000 (90% to trader)
        // Note: positive risk-adjusted return metric required (verified off-chain)

        // ── Tier 4: Elite Alpha (92.5% / 7.5%) ────────────────────────
        pub elite_min_volume_usd: u64,           // $3,000,000 cumulative volume
        pub elite_min_aum_usd: u64,              // $750,000 sustained AUM
        pub elite_min_track_record_days: u16,    // 120-day performance record
        pub elite_max_drawdown_bps: u16,         // 1800 (≤ 18%)
        pub elite_min_copiers: u32,              // 50 active copiers
        pub elite_trader_fee_bps: u16,           // 9250 (92.5% to trader)
        // Note: monthly copier PnL net positive required (verified off-chain)

        // ── Tier 5: Institutional Alpha (95% / 5%) ────────────────────
        pub institutional_min_volume_usd: u64,   // $5,000,000 cumulative volume
        pub institutional_min_aum_usd: u64,      // $1,000,000 sustained AUM
        pub institutional_min_track_record_days: u16, // 180 days (6 months)
        pub institutional_max_drawdown_bps: u16, // 1500 (≤ 15%)
        pub institutional_trader_fee_bps: u16,   // 9500 (95% to trader)
        // Note: verified identity/legal entity + manual governance review required

        pub authority: Pubkey,
        pub bump: u8,
    }
    ```

  - [ ] Build `initialize_tier_config()` instruction
  - [ ] Build `update_tier_config()` instruction (authority-only)
  - [ ] Derive TierConfig PDA: `["tier_config"]`
  - [ ] Write tests for all 5 tiers
  - **Est. Time:** 12 hours *(+4h vs original — extra tier + revenue split fields)*
  - **Blocker?** ❌ None

- [ ] **Tier Calculation Logic**
  - [ ] Build `calculate_trader_tier()` helper function supporting all 5 tiers
  - [ ] Read TierConfig PDA for threshold values
  - [ ] Compare master's stats against each tier (trades, volume, AUM, win rate, drawdown, copiers, retention)
  - [ ] Return tier level (1–5) and associated `trader_fee_bps`
  - [ ] Handle off-chain-only criteria (risk-adjusted return, copier PnL, identity verification) via a `manual_override` flag for Institutional
  - [ ] Cache tier calculation results
  - **Est. Time:** 8 hours *(+2h vs original)*
  - **Blocker?** ⚠️ Requires TierConfig PDA

- [ ] **Revenue Split Enforcement**
  - [ ] Update fee collection logic to read `trader_fee_bps` from TierConfig (instead of FeeConfig flat rate)
  - [ ] Validate `trader_fee_bps + platform_fee_bps == 10000` at runtime
  - [ ] Write tests for all 5 split scenarios (80/20, 85/15, 90/10, 92.5/7.5, 95/5)
  - **Est. Time:** 6 hours *(new task)*
  - **Blocker?** ⚠️ Requires Tier Calculation Logic complete

- [ ] **Performance Calculation System**
  - [ ] Calculate PnL (Profit and Loss)
  - [ ] Calculate ROI (Return on Investment)
  - [ ] Calculate win rate (% of profitable trades)
  - [ ] Calculate average trade size
  - [ ] Calculate Sharpe ratio (risk-adjusted returns)
  - [ ] Calculate rolling AUM
  - [ ] Calculate copier retention rate
  - [ ] Calculate trader tier (using updated TierConfig)
  - **Est. Time:** 14 hours *(+2h for AUM + retention metrics)*
  - **Blocker?** ⚠️ Financial math

- [ ] **Historical Data Storage**
  - [ ] Store daily snapshots of vault balances
  - [ ] Store trade history
  - [ ] Store performance metrics over time
  - [ ] Store tier progression history (track tier changes and dates)
  - [ ] Build efficient queries for time-series data
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

- [ ] **Analytics API Endpoints**
  - [ ] `GET /api/masters/:address/performance` (overall stats + current tier)
  - [ ] `GET /api/masters/:address/trades` (trade history)
  - [ ] `GET /api/masters/:address/chart` (performance chart data)
  - [ ] `GET /api/masters/:address/followers` (copier list + retention rate)
  - [ ] `GET /api/masters/:address/tier` (current tier, revenue split, progress to next tier)
  - [ ] `GET /api/config/tiers` (get all 5 tier thresholds + splits from TierConfig)
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

- [ ] **Performance Dashboard (Backend)**
  - [ ] Build data aggregation service
  - [ ] Cache frequently accessed metrics
  - [ ] Optimize database queries
  - [ ] Add tier badge logic for all 5 tiers
  - [ ] Add "progress to next tier" calculation
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

**Week 9 Goals (Updated):**

- ✅ TierConfig PDA deployed with 5-tier structure
- ✅ Revenue splits enforced per tier (80/20 → 95/5)
- ✅ Performance metrics calculated (including tier)
- ✅ Analytics API working
- ✅ Historical data tracked
- ✅ Trader progression system operational

---

### 📊 Tier Summary Table (Updated)

| Tier | Split | Min Volume | Min AUM | Max Drawdown | Min Track Record | Min Copiers |
| ------ | ------- | ------------ | --------- | -------------- | ------------------ | ------------- |
| Community Trader | 80 / 20 | $50k | $10k+ | 35% | 30 days | 1+ |
| Rising Trader | 85 / 15 | $300k | $50k+ | 25% | 60 days | 5+ |
| Verified Alpha | 90 / 10 | $1M | $250k+ | 20% | 90 days | 20+ |
| Elite Alpha | 92.5 / 7.5 | $3M | $750k+ | 18% | 120 days | 50+ |
| Institutional Alpha | 95 / 5 | $5M+ | $1M+ | 15% | 6 months | Manual review |

---

### Week 10: Mar 18-24 (Leaderboard System)

**Focus:** Ranking & Discovery

#### 🎯 Tasks_9 (Updated)

- [ ] **Ranking Algorithm**
  - [ ] Rank by total PnL
  - [ ] Rank by ROI
  - [ ] Rank by consistency (low volatility)
  - [ ] Rank by number of followers
  - [ ] Rank by tier level (read from TierConfig calculations)
  - [ ] Composite score calculation
  - **Est. Time:** 10 hours
  - **Blocker?** ⚠️ Algorithm design

- [ ] **Leaderboard API Endpoints**
  - [ ] `GET /api/leaderboard?sort=pnl` (top traders by PnL)
  - [ ] `GET /api/leaderboard?sort=roi` (top traders by ROI)
  - [ ] `GET /api/leaderboard?sort=followers` (most followed)
  - [ ] `GET /api/leaderboard?tier=verified_alpha` (filter by tier name)
  - [ ] `GET /api/leaderboard?category=memecoin` (category-specific)
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [ ] **Filtering & Search**
  - [ ] Filter by token category (DeFi, memecoin, etc.)
  - [ ] Filter by minimum followers
  - [ ] Filter by tier level (all 5 tiers)
  - [ ] Filter by time period (7d, 30d, all-time)
  - [ ] Search by wallet address or username
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [ ] **Pagination & Caching**
  - [ ] Implement pagination(Cursor or offset) (50 per page)
  - [ ] Cache leaderboard results(Redis? or Postgres?) (refresh every 5 min)
  - [ ] Optimize for fast loading
  - **Est. Time:** 6 hours
  - **Blocker?** ❌ None

**Week 10 Goals (Updated):**

- ✅ Leaderboard functional
- ✅ Can discover top traders (by tier, PnL, followers, etc.)
- ✅ Fast and responsive

---

### Week 11: Mar 25-31 (Social Features)

**Focus:** User Interaction

#### 🎯 Tasks_10

- [ ] **Follow/Unfollow System**
  - [ ] `POST /api/masters/:address/follow` (start copying)
  - [ ] `DELETE /api/masters/:address/unfollow` (stop copying)
  - [ ] Build follower/following counts
  - [ ] Store relationships in database
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [ ] **Notification System**
  - [ ] Notify copiers when master executes trade
  - [ ] Notify master when someone follows them
  - [ ] Email notifications (optional)
  - [ ] In-app notification center
  - **Est. Time:** 12 hours
  - **Blocker?** ⚠️ Real-time notifications

- [ ] **Master Trader Profiles**
  - [ ] Build profile page data structure
  - [ ] Add bio, avatar, social links
  - [ ] Display trade strategy description
  - [ ] Display tier badge (5-tier system)
  - [ ] Show current revenue split on profile
  - [ ] Show verified badge logic
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [ ] **Comments/Reviews (Optional)**
  - [ ] Allow copiers to rate masters (1-5 stars)
  - [ ] Allow copiers to leave comments
  - [ ] Moderation system
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

**Week 11 Goals:**

- ✅ Social features working
- ✅ Users can follow/unfollow
- ✅ Notifications sent
- ✅ Tier badges displayed (all 5 tiers)

---

### Week 12: Apr 1-7 (Testing & Milestone 3 Submission)

**Focus:** Polish + Demo

#### 🎯 Tasks_11 (Updated)

- [ ] **TierConfig Testing**
  - [ ] Test all 5 tier threshold updates
  - [ ] Test tier calculation logic for each tier boundary (edge cases)
  - [ ] Test revenue split enforcement (all 5 splits)
  - [ ] Test tier badge display across frontend
  - [ ] Verify tier progression tracking (tier-up and tier-down scenarios)
  - [ ] Test `manual_override` flag for Institutional Alpha
  - **Est. Time:** 10 hours *(+4h vs original)*
  - **Blocker?** ❌ None

- [ ] **Analytics Testing**
  - [ ] Verify performance calculations
  - [ ] Test with real historical data
  - [ ] Test leaderboard ranking accuracy (including tier-based ranking)
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

- [ ] **Social Features Testing**
  - [ ] Test follow/unfollow flow
  - [ ] Test notifications
  - [ ] Test with multiple users
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [ ] **UI/UX Polish (Backend Support)**
  - [ ] Optimize API response times
  - [ ] Add pagination where needed
  - [ ] Improve error messages
  - **Est. Time:** 6 hours
  - **Blocker?** ❌ None

- [ ] **Bug Fixes**
  - [ ] Fix all critical bugs
  - [ ] Fix high-priority bugs
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

- [ ] **Milestone 3 Demo Video**
  - [ ] Record demo showing:
    - Performance analytics dashboard
    - **5-tier system in action (badges, progression, revenue splits)**
    - Leaderboard filtering (by tier, PnL, etc.)
    - Follow/unfollow flow
    - Notifications
    - TierConfig threshold adjustments
    - **Revenue split changing as trader advances tiers**
  - **Est. Time:** 3 hours
  - **Blocker?** ❌ None

- [ ] **Documentation Update**
  - [ ] Document analytics API
  - [ ] Document social features API
  - [ ] Document updated TierConfig architecture (5 tiers)
  - [ ] Document tier calculation logic and revenue split enforcement
  - [ ] Update README
  - **Est. Time:** 5 hours
  - **Blocker?** ❌ None

- [ ] **Milestone 3 Submission**
  - [ ] Email client with deliverables
  - [ ] Highlight updated 5-tier TierConfig implementation
  - [ ] Highlight revenue split enforcement per tier
  - [ ] Request approval
  - [ ] Request payment (₦420,000)
  - **Est. Time:** 2 hours
  - **Blocker?** ❌ None

**Week 12 Goals (Updated):**

- ✅ Analytics & social features complete
- ✅ **5-tier TierConfig PDA implemented and working**
- ✅ **Revenue splits (80/20 → 95/5) enforced on-chain**
- ✅ Trader progression system operational
- ✅ All tests passing
- ✅ Milestone 3 submitted
- ✅ ₦420k payment requested

---

## 📋 MILESTONE 4: MAINNET DEPLOYMENT (Apr 13 - May 12)

### 🆕 **Updated with GovernanceConfig PDA & Immutability Strategy**

### Week 13: Apr 8-14 (Security Audit Prep + GovernanceConfig PDA)

**Focus:** Audit-Ready Code + Governance Architecture

#### 🎯 Tasks_12 (Updated)

- [ ] **🆕 GovernanceConfig PDA Implementation (NEW - CRITICAL)**
  - [ ] Design `GovernanceConfig` account structure

    ```rust
    #[account]
    pub struct GovernanceConfig {
        // Primary authority (founder → DAO later)
        pub primary_authority: Pubkey,
        
        // Emergency powers
        pub emergency_admin: Pubkey,        // Can pause protocol
        pub emergency_pause_enabled: bool,  // Global kill switch
        
        // Governance parameters
        pub timelock_seconds: i64,          // Delay before config changes take effect
        pub min_proposal_threshold: u64,    // Min votes to propose changes (future DAO)
        
        // Upgrade authority (should be multisig or DAO)
        pub upgrade_authority: Pubkey,
        
        pub bump: u8,
    }
    ```

  - [ ] Build `initialize_governance_config()` instruction
  - [ ] Build `update_governance_config()` instruction (authority-only)
  - [ ] Build `transfer_authority()` instruction (for founder → DAO transition)
  - [ ] Build `emergency_pause()` instruction (emergency admin only)
  - [ ] Build `emergency_resume()` instruction (emergency admin only)
  - [ ] Derive GovernanceConfig PDA: `["governance_config"]`
  - [ ] Write tests
  - [ ] **Document authority transition plan (founder → multisig → DAO)**
  - **Est. Time:** 12 hours
  - **Blocker?** ❌ None
  - **WHY CRITICAL:** Enables governed protocol upgrades and emergency responses

- [ ] **Update All Config PDAs to Read GovernanceConfig**
  - [ ] Modify FeeConfig updates to check GovernanceConfig.primary_authority
  - [ ] Modify RiskConfig updates to check GovernanceConfig.primary_authority
  - [ ] Modify ExecutionConfig updates to check GovernanceConfig.primary_authority
  - [ ] Modify TierConfig updates to check GovernanceConfig.primary_authority
  - [ ] Add timelock enforcement (config changes take effect after delay)
  - [ ] Write integration tests
  - **Est. Time:** 10 hours
  - **Blocker?** ⚠️ Requires GovernanceConfig PDA

- [ ] **🆕 Immutability Documentation (NEW - CRITICAL)**
  - [ ] Document immutable components:

    ```text
    IMMUTABLE (Cannot Change):
    - Custody model (non-custodial vaults)
    - Permission boundaries (vault-only execution)
    - Fee enforcement logic (high-water mark)
    - Risk guardrails (on-chain validation)
    - Trade finality (no reversal)
    - Event truth (only on real execution)
    
    MUTABLE (Config PDA controlled):
    - Fee percentages (FeeConfig)
    - Fee wallet address (FeeConfig)
    - Risk caps (RiskConfig)
    - Tier thresholds & revenue splits (TierConfig)
    - Jupiter routing (ExecutionConfig)
    - Governance authority (GovernanceConfig)
    ```

  - [ ] Create architecture diagram showing immutable core vs configurable edges
  - [ ] Document upgrade strategy for modular contracts
  - [ ] Write security assumptions document
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None
  - **WHY CRITICAL:** Auditors and investors need clarity on protocol invariants

- [ ] **Smart Contract Audit Preparation**
  - [ ] Code cleanup and comments
  - [ ] Remove unused code
  - [ ] Optimize gas usage
  - [ ] Document security considerations
  - [ ] Document all Config PDA interactions
  - **Est. Time:** 12 hours
  - **Blocker?** ❌ None

- [ ] **Security Review Checklist**
  - [ ] Check for reentrancy vulnerabilities
  - [ ] Verify all PDAs are properly derived
  - [ ] Verify all signer checks
  - [ ] Verify all balance checks
  - [ ] Verify Config PDA authority checks
  - [ ] Verify timelock enforcement
  - [ ] Test overflow/underflow scenarios
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

- [ ] **Submit for Audit**
  - [ ] Contact audit firm (client provides)
  - [ ] Submit code repository
  - [ ] Provide immutability documentation
  - [ ] Answer auditor questions
  - [ ] Wait for audit report
  - **Est. Time:** 4 hours + waiting time
  - **Blocker?** ⚠️ Waiting on auditor

- [ ] **Documentation for Auditors**
  - [ ] Architecture overview (include Config PDA diagram)
  - [ ] Data flow diagrams
  - [ ] Security model explanation (immutable vs mutable)
  - [ ] Config PDA update flows
  - [ ] Authority transition plan
  - [ ] Known limitations
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

**Week 13 Goals (Updated):**

- ✅ GovernanceConfig PDA implemented
- ✅ Immutability strategy documented
- ✅ Code audit-ready
- ✅ Submitted to auditors
- ✅ All 5 Config PDAs integrated and tested

---

### Week 14: Apr 15-21 (Mainnet Preparation)

**Focus:** Mainnet Infrastructure

#### 🎯 Tasks_13 (Updated)

- [ ] **Config PDA Mainnet Initialization Strategy**
  - [ ] Plan initial values for all 5 Config PDAs:
    - FeeConfig: Set initial fee wallet (founder), fee percentages
    - RiskConfig: Set conservative initial caps
    - ExecutionConfig: Set Jupiter parameters
    - TierConfig: Set 5-tier thresholds + revenue splits per PM spec
    - GovernanceConfig: Set founder as authority, set emergency admin
  - [ ] Document Config PDA initialization order
  - [ ] Create initialization scripts for mainnet
  - [ ] Test initialization on devnet
  - **Est. Time:** 6 hours
  - **Blocker?** ⚠️ Need client approval on initial values

- [ ] **Mainnet Deployment Setup**
  - [ ] Configure mainnet RPC endpoint
  - [ ] Set up mainnet wallet with SOL
  - [ ] Configure mainnet environment variables
  - [ ] Test connection to mainnet
  - **Est. Time:** 6 hours
  - **Blocker?** ⚠️ Client provides mainnet funds

- [ ] **Database Migration to Production**
  - [ ] Set up production PostgreSQL database
  - [ ] Run migrations on production
  - [ ] Set up backups
  - [ ] Test connection from backend
  - **Est. Time:** 8 hours
  - **Blocker?** ⚠️ Client provides AWS/DB access

- [ ] **Deploy Smart Contracts to Mainnet**
  - [ ] Deploy Vault program
  - [ ] Deploy Master Execution Vault program
  - [ ] **Initialize all 5 Config PDAs with approved values**
  - [ ] Verify programs on Solana Explorer
  - [ ] Update program IDs in backend
  - [ ] Verify Config PDA addresses
  - **Est. Time:** 8 hours
  - **Blocker?** ⚠️ Audit must be complete first

- [ ] **Backend Deployment**
  - [ ] Deploy to AWS/Heroku/VPS
  - [ ] Configure environment variables (include all Config PDA addresses)
  - [ ] Set up SSL certificates
  - [ ] Configure domain
  - **Est. Time:** 10 hours
  - **Blocker?** ⚠️ Client provides infrastructure

- [ ] **CI/CD Pipeline Setup**
  - [ ] Set up GitHub Actions
  - [ ] Automated testing on push
  - [ ] Automated deployment to staging
  - [ ] Manual deployment to production
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

**Week 14 Goals (Updated):**

- ✅ Mainnet infrastructure ready
- ✅ Smart contracts deployed
- ✅ **All 5 Config PDAs initialized on mainnet**
- ✅ Backend deployed
- ✅ Config PDA addresses documented

---

### Week 15: Apr 22-28 (Monitoring & Optimization)

**Focus:** Production Readiness

#### 🎯 Tasks_14 (Updated)

- [ ] **Config PDA Monitoring**
  - [ ] Set up alerts for Config PDA updates
  - [ ] Build Config PDA audit log (track all changes)
  - [ ] Create admin dashboard for Config PDA management
  - [ ] Test fee wallet migration flow
  - [ ] Test authority transfer flow (founder → multisig simulation)
  - **Est. Time:** 8 hours
  - **Blocker?** ❌ None

- [ ] **Monitoring Setup**
  - [ ] Set up error tracking (Sentry/LogRocket)
  - [ ] Set up uptime monitoring (Pingdom/UptimeRobot)
  - [ ] Set up performance monitoring (New Relic/Datadog)
  - [ ] Configure alerts for critical errors
  - [ ] Configure alerts for Config PDA changes
  - **Est. Time:** 8 hours
  - **Blocker?** ⚠️ Client provides monitoring accounts

- [ ] **Performance Optimization**
  - [ ] Database query optimization
  - [ ] API response time optimization
  - [ ] Caching strategy implementation (cache Config PDA values)
  - [ ] Load testing and bottleneck identification
  - **Est. Time:** 12 hours
  - **Blocker?** ❌ None

- [ ] **Scaling Preparation**
  - [ ] Set up load balancer (optional)
  - [ ] Configure auto-scaling (optional)
  - [ ] Optimize for high user concurrency
  - **Est. Time:** 8 hours
  - **Blocker?** ⚠️ Depends on infrastructure

- [ ] **Revenue Tracking Dashboard**
  - [ ] Track total fees collected (read from FeeConfig.fee_wallet)
  - [ ] Track fees per master trader
  - [ ] Track platform revenue over time
  - [ ] Build simple admin dashboard
  - [ ] Add Config PDA value history
  - [ ] **Track revenue splits per tier (how much going to each tier's traders)**
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

- [ ] **Transaction Logging**
  - [ ] Log all transactions
  - [ ] Log all Config PDA updates
  - [ ] Store in separate logs table
  - [ ] Set up log rotation
  - **Est. Time:** 4 hours
  - **Blocker?** ❌ None

**Week 15 Goals (Updated):**

- ✅ Monitoring in place
- ✅ Config PDA admin dashboard working
- ✅ System optimized
- ✅ Revenue tracking accurate
- ✅ Ready for launch

---

### Week 16: Apr 29 - May 5 (Testing + Documentation)

**Focus:** Final Polish

#### 🎯 Tasks_15 (Updated)

- [ ] **Config PDA Mainnet Testing**
  - [ ] Test fee percentage updates on mainnet
  - [ ] Test fee wallet migration (simple → new address)
  - [ ] Test risk cap adjustments
  - [ ] Test all 5 tier threshold updates
  - [ ] Test emergency pause functionality
  - [ ] Verify timelock enforcement
  - [ ] Test revenue split changes per tier
  - **Est. Time:** 10 hours *(+2h for 5-tier testing)*
  - **Blocker?** ⚠️ Need test SOL on mainnet

- [ ] **End-to-End Mainnet Testing**
  - [ ] Create real vaults with real SOL
  - [ ] Execute real trades
  - [ ] Verify all features work
  - [ ] Test with 5+ real users
  - [ ] Verify fees collected to correct wallet
  - [ ] Test all Config PDA integrations
  - [ ] **Verify revenue splits applied correctly for traders at each tier**
  - **Est. Time:** 12 hours
  - **Blocker?** ⚠️ Need test users

- [ ] **Edge Case Testing**
  - [ ] Test insufficient balance scenarios
  - [ ] Test network failures
  - [ ] Test concurrent trades
  - [ ] Test extreme market conditions
  - [ ] Test Config PDA concurrent updates
  - [ ] Test tier boundary transitions (just below / just above threshold)
  - **Est. Time:** 10 hours
  - **Blocker?** ❌ None

- [ ] **Bug Fixes**
  - [ ] Fix all critical bugs found
  - [ ] Fix high-priority bugs
  - [ ] Document known minor issues
  - **Est. Time:** 16 hours (depends on findings)
  - **Blocker?** ❌ None

- [ ] **User Acceptance Testing Support**
  - [ ] Support client team testing
  - [ ] Fix issues they find
  - [ ] Answer questions
  - **Est. Time:** 8 hours
  - **Blocker?** ⚠️ Depends on client availability

**Week 16 Goals (Updated):**

- ✅ No critical bugs
- ✅ Config PDAs tested on mainnet (all 5 tiers)
- ✅ Platform stable
- ✅ Ready for launch

---

### Week 17: May 6-12 (Documentation + Launch)

**Focus:** Final Delivery

#### 🎯 Tasks_16 (Updated)

- [ ] **Config PDA Documentation**
  - [ ] Write "Config PDA Admin Guide" for client
  - [ ] Document how to update fee percentages
  - [ ] Document fee wallet migration process
  - [ ] Document risk cap adjustment process
  - [ ] **Document all 5 tier thresholds and revenue splits**
  - [ ] **Document how to adjust tier requirements and splits**
  - [ ] Document authority transfer process (founder → multisig → DAO)
  - [ ] Document emergency procedures (pause protocol)
  - [ ] Add troubleshooting section
  - **Est. Time:** 10 hours *(+2h for 5-tier docs)*
  - **Blocker?** ❌ None

- [ ] **Complete API Documentation**
  - [ ] Document all endpoints
  - [ ] Add authentication examples
  - [ ] Add error codes
  - [ ] Add rate limiting info
  - [ ] Document Config PDA read endpoints
  - **Est. Time:** 6 hours
  - **Blocker?** ❌ None

- [ ] **Smart Contract Documentation**
  - [ ] Document all instructions
  - [ ] Explain account structures
  - [ ] Document all 5 Config PDAs
  - [ ] Add usage examples
  - [ ] Security considerations
  - [ ] Immutability vs mutability guide
  - **Est. Time:** 6 hours
  - **Blocker?** ❌ None

- [ ] **Deployment Guide**
  - [ ] Step-by-step deployment instructions
  - [ ] Environment setup
  - [ ] Database migrations
  - [ ] Config PDA initialization guide
  - [ ] Troubleshooting section
  - **Est. Time:** 4 hours
  - **Blocker?** ❌ None

- [ ] **System Architecture Documentation**
  - [ ] Architecture diagrams (include Config PDA layer)
  - [ ] Data flow diagrams
  - [ ] Component descriptions
  - [ ] Technology stack overview
  - [ ] Immutable core vs configurable edges diagram
  - **Est. Time:** 6 hours
  - **Blocker?** ❌ None

- [ ] **Governance Transition Plan**
  - [ ] Document steps to transfer authority from founder to multisig
  - [ ] Document steps to eventually transfer to DAO
  - [ ] Document timelock best practices
  - [ ] Document emergency response procedures
  - **Est. Time:** 4 hours
  - **Blocker?** ❌ None

- [ ] **Troubleshooting Guide**
  - [ ] Common issues and solutions
  - [ ] Error messages explained
  - [ ] Performance tuning tips
  - [ ] Config PDA debugging guide
  - **Est. Time:** 4 hours
  - **Blocker?** ❌ None

- [ ] **Client Team Training**
  - [ ] Schedule training session
  - [ ] Walk through admin dashboard
  - [ ] Explain monitoring tools
  - [ ] **Demonstrate Config PDA management**
  - [ ] Show fee wallet migration process
  - [ ] **Walk through 5-tier system and how to adjust thresholds**
  - [ ] Answer questions
  - **Est. Time:** 4 hours
  - **Blocker?** ⚠️ Client schedule

- [ ] **Final Demo Video**
  - [ ] Record comprehensive demo
  - [ ] Show all major features
  - [ ] Demonstrate admin functions
  - [ ] **Show Config PDA updates in action (including tier adjustments)**
  - [ ] Show live on mainnet
  - **Est. Time:** 3 hours
  - **Blocker?** ❌ None

- [ ] **Code Repository Finalization**
  - [ ] Clean up branches
  - [ ] Write final README
  - [ ] Add Config PDA architecture section
  - [ ] Add license
  - [ ] Archive/organize
  - **Est. Time:** 3 hours
  - **Blocker?** ❌ None

- [ ] **Milestone 4 Submission**
  - [ ] Submit all deliverables
  - [ ] Highlight Config PDA architecture
  - [ ] Highlight immutability strategy
  - [ ] Provide governance transition plan
  - [ ] Request final approval
  - [ ] Request final payment (₦420k)
  - **Est. Time:** 2 hours
  - **Blocker?** ❌ None

**Week 17 Goals (Updated):**

- ✅ All documentation complete
- ✅ **Config PDA admin guide delivered (5-tier system documented)**
- ✅ **Governance transition plan documented**
- ✅ Platform launched
- ✅ Final payment requested

---

## 📊 SUMMARY: Config PDA Distribution Across Milestones

| Milestone | Config PDAs Implemented | Why These? |
| ----------- | ------------------------- | ----------- |
| **M2: Copy Trading** | FeeConfig, RiskConfig, ExecutionConfig | Fee collection, risk enforcement, Jupiter routing |
| **M3: Analytics** | TierConfig | 5-tier trader progression + revenue splits (80/20 → 95/5) |
| **M4: Mainnet** | GovernanceConfig | Authority management, emergency controls |

---

## 🎯 KEY ARCHITECTURAL PRINCIPLES

### **Immutable Core** (Cannot Change)

- ✅ Non-custodial vaults
- ✅ Vault-only execution
- ✅ High-water mark fee enforcement
- ✅ Risk guardrails (on-chain validation)
- ✅ Trade finality
- ✅ Event truth

### **Configurable Edges** (Config PDA Controlled)

- ⚙️ Fee percentages (FeeConfig)
- ⚙️ Fee wallet address (FeeConfig)
- ⚙️ Risk caps (RiskConfig)
- ⚙️ Tier thresholds & revenue splits (TierConfig — 5 tiers, 80/20 to 95/5)
- ⚙️ Jupiter parameters (ExecutionConfig)
- ⚙️ Governance authority (GovernanceConfig)

### **The Golden Rule**

> Rules live in code. Numbers live in Config PDAs.

---

## 💰 PAYMENT TRACKER (Unchanged)

| Milestone | Amount | Status | Due Date |
| ----------- | -------- | -------- | ---------- |
| Upfront (40%) | ₦840,000 | ✅ PAID | Jan 14, 2025 |
| Milestone 2 (20%) | ₦420,000 | ⏳ PENDING | Mar 12, 2025 |
| Milestone 3 (20%) | ₦420,000 | ⏳ PENDING | Apr 12, 2025 |
| Milestone 4 (20%) | ₦420,000 | ⏳ PENDING | May 12, 2025 |
| **TOTAL PAID** | **₦840,000** | - | - |
| **REMAINING** | **₦1,260,000** | - | - |

---

## 🚨 UPDATED RISK TRACKER

| Risk | Impact | Mitigation | Status |
| ------ | -------- | ------------ | -------- |
| Config PDA complexity | Medium | Clear documentation, phased implementation | ⚠️ MONITOR |
| Fee wallet migration testing | Medium | Test on devnet extensively | ⚠️ MONITOR |
| Governance authority transition | High | Document process clearly, test thoroughly | 🔴 HIGH PRIORITY |
| 5-tier revenue split enforcement | Medium | Validate trader_fee_bps + platform_fee_bps == 10000 at runtime | ⚠️ MONITOR |
| Institutional Alpha manual review flow | Medium | Design off-chain governance approval process early | ⚠️ MONITOR |
| All original M2-M4 risks | Various | (Same as original tracker) | ⚠️ MONITOR |

---

## 📞 CLIENT COMMUNICATION (Updated)

### Weekly Check-ins (Updated for Config PDAs)

- [ ] Feb 11: M2 kickoff + **FeeConfig demo**
- [ ] Feb 18: Jupiter integration + **ExecutionConfig demo**
- [ ] Feb 25: Risk management + **RiskConfig demo**
- [ ] Mar 7: Milestone 2 submission + **Config PDA overview**
- [ ] Mar 14: M3 kickoff + **TierConfig demo (5-tier system)**
- [ ] Apr 11: M4 kickoff + **GovernanceConfig demo**
- [ ] May 9: Final delivery + **Config PDA admin training**

---

**Last updated:** March 2026 (v3.0 - 5-Tier Structure Update per PM Requirements)

## 💡 PRO TIPS

### Stay On Track

1. **Work in sprints**: Focus on one week at a time
2. **Demo often**: Show progress weekly, even if small
3. **Ask early**: If blocked, ask client/team immediately
4. **Document as you go**: Don't leave docs to the end
5. **Test constantly**: Don't wait for "testing phase"

### Avoid Common Traps

- ❌ Don't over-engineer early features
- ❌ Don't wait for "perfect" code before demoing
- ❌ Don't skip weekly updates (client gets nervous)
- ❌ Don't forget to push code to GitHub daily
- ❌ Don't ignore small bugs (they compound)
- 🆕 ❌ **Don't skip Master Execution Vault - it's the foundation of everything**
- 🆕 ❌ **Don't hard-code tier thresholds or revenue splits — they live in TierConfig PDA**

### Communication

- ✅ Over-communicate progress
- ✅ Under-promise, over-deliver
- ✅ Be honest about blockers
- ✅ Celebrate small wins with client

---

## 🎉 MOTIVATIONAL MILESTONES

- **₦840k received** ✅ (Completed!)
- **First vault created on devnet** ✅ (Completed!)
- **Master Execution Vault deployed** ✅ (Completed!)
- **First successful copy trade** ✅ (Completed!)
- **₦1,260k earned (M2 paid)** ✅ (Completed!)
- **₦1,680k earned (M3 paid)** 🎯
- **Mainnet launch** 🎯
- **₦2,100k earned (Final payment)** 🎯
- **Equity formalized** 🎯

---

## 🆕 CRITICAL ARCHITECTURE NOTE

**Master Execution Vault is the backbone of Zephyr's revenue model.**

Without it:

- ❌ Masters can trade from wallets and bypass fees
- ❌ No on-chain enforcement of success fees
- ❌ No guarantee copiers mirror the right trades
- ❌ Platform can be gamed by malicious actors
- ❌ Institutional investors will reject the model

With it:

- ✅ All trades forced through vault (no bypass)
- ✅ Fees automatically collected on-chain
- ✅ Copiers guaranteed to mirror correct trades
- ✅ Audit-friendly, deterministic execution
- ✅ Institutional-grade architecture

**You've got this! 💪 Now go build something amazing.**

### Last updated: March 2026 (v3.0 - 5-Tier Structure)
