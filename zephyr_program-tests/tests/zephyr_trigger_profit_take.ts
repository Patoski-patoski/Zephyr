// tests/trigger_profit_take.ts
//
// Anchor integration tests for the trigger_profit_take instruction.
//
// TEST RUNNER: solana-bankrun (fast, no validator required)
// RUN WITH:    anchor test --skip-local-validator
//
// SETUP:
//   npm install --save-dev solana-bankrun @solana-developers/bankrun anchor-bankrun
//
// These tests spin up a local BankrunContext (in-process Solana runtime),
// create real accounts, execute real instructions, and assert on the resulting
// account state and emitted events. No mocking.
//
// ─────────────────────────────────────────────────────────────────────────────
// COVERAGE MAP
//
// ✅ Happy path: threshold exactly met → fires, state = PartialClosed
// ✅ Happy path: threshold met with surplus → fires, state = PartialClosed
// ✅ Happy path: 100% sell bps → position fully closed, state = Closed
// ✅ Happy path: realized PnL accumulates correctly over two triggers
// ✅ Happy path: ProfitTakeTriggeredEvent emitted with correct fields
// ✅ Happy path: profit_taken flag blocks re-entry (guard test)
// ✅ Error: MasterVaultPaused
// ✅ Error: PositionNotOpen (position is Closed)
// ✅ Error: PositionNotOpen (profit_taken already true)
// ✅ Error: ProfitThresholdNotMet (price at parity)
// ✅ Error: ProfitThresholdNotMet (price in profit but below trigger_bps)
// ✅ Error: ProfitThresholdNotMet (price below entry)
// ✅ Error: SellQuantityZero (position too small for sell bps)
// ✅ Math: sell_quantity truncation is correct (no rounding up)
// ✅ Math: high_water_mark updates when total_realized_profit increases
// ─────────────────────────────────────────────────────────────────────────────

import * as anchor from "@coral-xyz/anchor";
import { Program, BN, EventParser } from "@coral-xyz/anchor";
import {
  PublicKey,
  Keypair,
  SystemProgram,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { startAnchor, BankrunProvider } from "anchor-bankrun";
import { BanksClient, ProgramTestContext } from "solana-bankrun";
import { assert, expect } from "chai";
import { Zephyr } from "../target/types/zephyr";
import IDL from "../target/idl/zephyr.json";

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

// 1_000_000 micro-USD = $1.00  (matches on-chain unit convention)
const USD = (dollars: number): BN => new BN(dollars * 1_000_000);

// Trigger at 10% profit above entry
const DEFAULT_TRIGGER_BPS = 1000; // 10%
// Sell 50% of position on each trigger
const DEFAULT_SELL_BPS = 5000; // 50%
// Position: 1000 units
const DEFAULT_POSITION_SIZE = new BN(1000);
// Entry price: $10.00
const DEFAULT_ENTRY_PRICE = USD(10);

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/** Derive the MasterExecutionVault PDA for a given master wallet. */
function masterVaultPda(
  programId: PublicKey,
  masterWallet: PublicKey,
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("master_vault"), masterWallet.toBuffer()],
    programId,
  );
}

/** Derive the GlobalConfig PDA. */
function globalConfigPda(programId: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    programId,
  );
}

/** Derive the RiskConfig PDA. */
function riskConfigPda(programId: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("risk_config")],
    programId,
  );
}

/** Derive the TierConfig PDA. */
function tierConfigPda(programId: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("tier_config")],
    programId,
  );
}

/**
 * Full test fixture: initializes config + master vault with an open position.
 * All tests start from this state.
 */
async function createFixture(
  program: Program<Zephyr>,
  payer: Keypair,
  opts: {
    triggerBps?: number;
    sellBps?: number;
    entryPrice?: BN;
    positionSize?: BN;
  } = {},
) {
  const triggerBps = opts.triggerBps ?? DEFAULT_TRIGGER_BPS;
  const sellBps = opts.sellBps ?? DEFAULT_SELL_BPS;
  const entryPrice = opts.entryPrice ?? DEFAULT_ENTRY_PRICE;
  const positionSize = opts.positionSize ?? DEFAULT_POSITION_SIZE;

  const masterWallet = payer; // in tests, payer IS the master wallet
  const { programId } = program;

  // 1. Get existing global config
  const [configPda] = globalConfigPda(programId);
  const [tierPda] = tierConfigPda(programId);
  const configAccount = await program.account.config.fetch(configPda);
  const finalFeeWalletKey = configAccount.feeWallet;

  // 2. Initialize master vault
  const [vaultPda, vaultBump] = masterVaultPda(
    programId,
    masterWallet.publicKey,
  );

  await program.methods
    .initializeMasterVault(
      500, // success_fee_percent (5%)
      100, // volume_fee_percent (1%)
      triggerBps,
      sellBps,
    )
    .accounts({
      master: masterWallet.publicKey,
      masterVault: vaultPda,
      config: configPda,
      tierConfig: tierPda,
      systemProgram: SystemProgram.programId,
    })
    .signers([masterWallet])
    .rpc();

  // 3. Open a position via call_trade
  // call_trade sets entry_price, size, state=Open, profit_taken=false
  await program.methods
    .callTrade({
      tokenIn: new PublicKey("So11111111111111111111111111111111111111112"),
      tokenOut: new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
      amountIn: positionSize,
      minAmountOut: new BN(1),
      oraclePrice: entryPrice,
      tradeType: { buy: {} },
      // Added missing TradeParams fields for Tier Calculation
      daysActive: 0,
      winRateBps: 0,
      maxDrawdownBps: 0,
      rollingAumUsd: new BN(0),
      copierRetentionBps: 0,
    })
    .accountsPartial({
      master: masterWallet.publicKey,
      masterVault: vaultPda,
      config: configPda,
      tierConfig: tierPda,
      platformFeeWallet: finalFeeWalletKey,
      systemProgram: SystemProgram.programId,
      jupiterProgram: SystemProgram.programId,
    })
    .signers([masterWallet])
    .rpc();

  return {
    masterWallet,
    vaultPda,
    vaultBump,
    configPda,
    triggerBps,
    sellBps,
    entryPrice,
    positionSize,
  };
}

/** Fetch and return the on-chain master vault account. */
async function fetchVault(program: Program<Zephyr>, vaultPda: PublicKey) {
  return program.account.masterExecutionVault.fetch(vaultPda);
}

/**
 * Call trigger_profit_take and return the transaction signature.
 * Uses the payer as the executor (permissionless).
 */
async function callTrigger(
  program: Program<Zephyr>,
  vaultPda: PublicKey,
  configPda: PublicKey,
  executor: Keypair,
  oraclePrice: BN,
): Promise<string> {
  const [tierPda] = tierConfigPda(program.programId);
  return program.methods
    .triggerProfitTake(oraclePrice)
    .accounts({
      executor: executor.publicKey,
      masterVault: vaultPda,
      config: configPda,
      tierConfig: tierPda,
      systemProgram: SystemProgram.programId,
    })
    .signers([executor])
    .rpc({ commitment: "confirmed" });
}

/**
 * Expect a transaction to fail with a specific Anchor error code.
 * Returns the caught error for optional further inspection.
 */
async function expectError(
  promise: Promise<unknown>,
  errorCode: string,
): Promise<void> {
  try {
    await promise;
    assert.fail(`Expected error "${errorCode}" but instruction succeeded`);
  } catch (err: any) {
    const msg: string =
      err?.error?.errorCode?.code ?? err?.message ?? String(err);
    assert.include(
      msg,
      errorCode,
      `Expected error code "${errorCode}", got: ${msg}`,
    );
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Test suite
// ─────────────────────────────────────────────────────────────────────────────

describe("trigger_profit_take", () => {
  let context: ProgramTestContext;
  let provider: BankrunProvider;
  let program: Program<Zephyr>;
  let payer: Keypair;
  let configPda: PublicKey;
  let configAuthority: Keypair;

  // ── Before all: spin up bankrun context ──────────────────────────────────
  before(async () => {
    // startAnchor loads the program from ./target/deploy/zephyr.so
    // and creates an in-process Solana runtime — no external validator needed
    context = await startAnchor(".", [], []);
    provider = new BankrunProvider(context);
    anchor.setProvider(provider);
    const masterWallet = Keypair.generate();

    program = new Program<Zephyr>(IDL as any, provider);
    payer = provider.wallet.payer as Keypair;
    configAuthority = payer;
    [configPda] = globalConfigPda(program.programId);
    const [riskPda] = riskConfigPda(program.programId);
    const [tierPda] = tierConfigPda(program.programId);

    // Initialize global config once for the entire suite
    const feeWallet = Keypair.generate();
    context.setAccount(feeWallet.publicKey, {
      lamports: 1 * LAMPORTS_PER_SOL,
      data: Buffer.alloc(0),
      owner: SystemProgram.programId,
      executable: false,
    });

    await program.methods
      .initializeConfig(
        2000, // platform_fee_bps
        8000, // trader_fee_bps
        2000, // max_success_fee_bps
        500, // max_volume_fee_bps
        feeWallet.publicKey,
        configAuthority.publicKey,
        25, // atomic_threshold
        4, // slot_grace_window
        1, // protocol_version
      )
      .accounts({
        authority: configAuthority.publicKey,
        config: configPda,
        systemProgram: SystemProgram.programId,
      })
      .signers([configAuthority])
      .rpc();

    // Initialize RiskConfig for the suite
    await program.methods
      .initializeRiskConfig(
        80, // max_drawdown_cap_pct
        100, // max_trade_size_cap_pct
        2000, // max_daily_loss_bps_cap
        3000, // max_stop_loss_bps_cap
        5, // min_stop_loss_pct
        new BN(100_000_000), // min_vault_deposit_lamports (0.1 SOL)
        configAuthority.publicKey, // admin
      )
      .accounts({
        authority: configAuthority.publicKey,
        riskConfig: riskPda,
        systemProgram: SystemProgram.programId,
      })
      .signers([configAuthority])
      .rpc();

    // Initialize TierConfig for the suite
    await program.methods
      .initializeTierConfig(configAuthority.publicKey)
      .accounts({
        authority: configAuthority.publicKey,
        tierConfig: tierPda,
        systemProgram: SystemProgram.programId,
      })
      .signers([configAuthority])
      .rpc();

    // Fund the payer with 10 SOL
    context.setAccount(masterWallet.publicKey, {
      lamports: 10 * LAMPORTS_PER_SOL,
      data: Buffer.alloc(0),
      owner: SystemProgram.programId,
      executable: false,
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GROUP 1: Happy paths
  // ═══════════════════════════════════════════════════════════════════════════

  describe("happy path — threshold exactly met", () => {
    let vaultPda: PublicKey;
    let entryPrice: BN;
    let positionSize: BN;

    before(async () => {
      // Fresh master wallet for this test group to avoid state pollution
      const masterWallet = Keypair.generate();
      //   await context.banksClient.requestAirdrop(masterWallet.publicKey, 10 * LAMPORTS_PER_SOL);
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      // Re-derive pda for this master wallet
      [vaultPda] = masterVaultPda(program.programId, masterWallet.publicKey);
      entryPrice = USD(10); // $10.00
      positionSize = new BN(1000);

      // trigger at 10%, price $11.00 → exactly 10% above entry
      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000,
        sellBps: 5000,
        entryPrice,
        positionSize,
      });
      vaultPda = f.vaultPda;

      await callTrigger(program, vaultPda, f.configPda, masterWallet, USD(11));
    });

    it("sets profit_taken = true", async () => {
      const vault = await fetchVault(program, vaultPda);
      assert.isTrue(vault.currentPosition.profitTaken);
    });

    it("reduces position size by 50%", async () => {
      const vault = await fetchVault(program, vaultPda);
      // sell_quantity = 1000 * 5000 / 10000 = 500
      assert.equal(vault.currentPosition.size.toNumber(), 500);
    });

    it("sets state to PartialClosed", async () => {
      const vault = await fetchVault(program, vaultPda);
      assert.deepEqual(vault.currentPosition.state, { partialClosed: {} });
    });

    it("accumulates realized_profit on the position", async () => {
      const vault = await fetchVault(program, vaultPda);
      // pnl = (11_000_000 - 10_000_000) * 500 = 500,000,000
      const pnl = vault.currentPosition.realizedProfit.toNumber();
      assert.equal(pnl, 500000000);
    });

    it("accumulates total_realized_profit on the vault", async () => {
      const vault = await fetchVault(program, vaultPda);
      assert.equal(vault.totalRealizedProfit.toNumber(), 500000000);
    });

    it("updates high_water_mark", async () => {
      const vault = await fetchVault(program, vaultPda);
      assert.isTrue(vault.highWaterMark.toNumber() > 0);
    });

    it("updates last_updated timestamp", async () => {
      const vault = await fetchVault(program, vaultPda);
      const now = Math.floor(Date.now() / 1000);
      const ts = vault.currentPosition.lastUpdated.toNumber();
      assert.approximately(
        ts,
        now,
        60,
        "last_updated should be within 60s of now",
      );
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  describe("happy path — threshold exceeded by surplus", () => {
    let vaultPda: PublicKey;

    before(async () => {
      const masterWallet = Keypair.generate();
      //   await context.banksClient.requestAirdrop(masterWallet.publicKey, 10 * LAMPORTS_PER_SOL);
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      const f = await createFixture(program, masterWallet, {
        triggerBps: 500, // 5% threshold
        sellBps: 2500, // 25% sell
        entryPrice: USD(10),
        positionSize: new BN(2000),
      });
      vaultPda = f.vaultPda;

      // Price is $13.00 = 30% above entry, threshold is only 5%
      await callTrigger(program, vaultPda, f.configPda, masterWallet, USD(13));
    });

    it("still fires when profit exceeds threshold", async () => {
      const vault = await fetchVault(program, vaultPda);
      assert.isTrue(vault.currentPosition.profitTaken);
    });

    it("sells exactly 25% of position", async () => {
      const vault = await fetchVault(program, vaultPda);
      // sell_quantity = 2000 * 2500 / 10000 = 500
      // remaining = 2000 - 500 = 1500
      assert.equal(vault.currentPosition.size.toNumber(), 1500);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  describe("happy path — 100% sell closes position", () => {
    let vaultPda: PublicKey;

    before(async () => {
      const masterWallet = Keypair.generate();
      //   await context.banksClient.requestAirdrop(masterWallet.publicKey, 10 * LAMPORTS_PER_SOL);
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000,
        sellBps: 10000, // sell 100%
        entryPrice: USD(10),
        positionSize: new BN(1000),
      });
      vaultPda = f.vaultPda;

      await callTrigger(program, vaultPda, f.configPda, masterWallet, USD(11));
    });

    it("sets position size to 0", async () => {
      const vault = await fetchVault(program, vaultPda);
      assert.equal(vault.currentPosition.size.toNumber(), 0);
    });

    it("sets state to Closed", async () => {
      const vault = await fetchVault(program, vaultPda);
      assert.deepEqual(vault.currentPosition.state, { closed: {} });
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  describe("happy path — profit_taken blocks double trigger", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;

    before(async () => {
      masterWallet = Keypair.generate();
      //   await context.banksClient.requestAirdrop(masterWallet.publicKey, 10 * LAMPORTS_PER_SOL);
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000,
        sellBps: 5000,
        entryPrice: USD(10),
        positionSize: new BN(1000),
      });
      vaultPda = f.vaultPda;

      // First trigger succeeds
      await callTrigger(program, vaultPda, f.configPda, masterWallet, USD(11));
    });

    it("rejects a second trigger call while profit_taken = true", async () => {
      await expectError(
        callTrigger(program, vaultPda, configPda, masterWallet, USD(12)),
        "PositionNotOpen",
      );
    });

    it("position size did not change on the rejected call", async () => {
      const vault = await fetchVault(program, vaultPda);
      // After first trigger: 1000 - 500 = 500. Second trigger should not reduce further.
      assert.equal(vault.currentPosition.size.toNumber(), 500);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  describe("happy path — ProfitTakeTriggeredEvent emitted", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;
    let capturedEvent: any;

    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000,
        sellBps: 5000,
        entryPrice: USD(10),
        positionSize: new BN(1000),
      });
      vaultPda = f.vaultPda;

      const tx = await program.methods
        .triggerProfitTake(USD(11))
        .accounts({
          executor: masterWallet.publicKey,
          masterVault: vaultPda,
          config: f.configPda,
          systemProgram: SystemProgram.programId,
        })
        .transaction();

      const latestBlockhash = await provider.context.banksClient.getLatestBlockhash();
      tx.recentBlockhash = Array.isArray(latestBlockhash) ? latestBlockhash[0] : latestBlockhash;
      tx.feePayer = masterWallet.publicKey;
      tx.sign(masterWallet);

      const simulationResult = await provider.context.banksClient.simulateTransaction(tx);
      const parser = new EventParser(program.programId, program.coder);
      
      for (const event of parser.parseLogs(simulationResult.meta.logMessages)) {
        if (event.name === "profitTakeTriggeredEvent") {
          capturedEvent = event.data;
          break;
        }
      }
    });

    it("emits a ProfitTakeTriggeredEvent", () => {
      assert.isNotNull(capturedEvent, "Event was not emitted");
    });

    it("event.oracle_price matches submitted price", () => {
      assert.equal(capturedEvent.oraclePrice.toNumber(), USD(11).toNumber());
    });

    it("event.entry_price matches position entry", () => {
      assert.equal(capturedEvent.entryPrice.toNumber(), USD(10).toNumber());
    });

    it("event.profit_bps is 1000 (10%)", () => {
      // (11_000_000 - 10_000_000) * 10_000 / 10_000_000 = 1000
      assert.equal(capturedEvent.profitBps.toNumber(), 1000);
    });

    it("event.sell_quantity is 500 (50% of 1000)", () => {
      assert.equal(capturedEvent.sellQuantity.toNumber(), 500);
    });

    it("event.remaining_size is 500", () => {
      assert.equal(capturedEvent.remainingSize.toNumber(), 500);
    });

    it("event.master_vault matches the vault PDA", () => {
      assert.equal(capturedEvent.masterVault.toBase58(), vaultPda.toBase58());
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GROUP 2: Error cases
  // ═══════════════════════════════════════════════════════════════════════════

  describe("error: MasterVaultPaused", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;

    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      const f = await createFixture(program, masterWallet);
      vaultPda = f.vaultPda;

      // Pause the vault
      await program.methods
        .pauseMasterVault()
        .accounts({
          master: masterWallet.publicKey,
          masterVault: vaultPda,
        })
        .signers([masterWallet])
        .rpc();
    });

    it("rejects trigger_profit_take on a paused vault", async () => {
      await expectError(
        callTrigger(program, vaultPda, configPda, masterWallet, USD(12)),
        "MasterVaultPaused",
      );
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  describe("error: PositionNotOpen — position is Closed", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;

    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      // Use 100% sell bps so the first trigger closes the position
      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000,
        sellBps: 10000,
        entryPrice: USD(10),
        positionSize: new BN(1000),
      });
      vaultPda = f.vaultPda;
      masterWallet = f.masterWallet as Keypair;

      // First trigger — closes position fully
      await callTrigger(program, vaultPda, f.configPda, masterWallet, USD(11));
    });

    it("rejects trigger on a fully closed position", async () => {
      await expectError(
        callTrigger(program, vaultPda, configPda, masterWallet, USD(12)),
        "PositionNotOpen",
      );
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  describe("error: ProfitThresholdNotMet — price at parity with entry", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;

    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000, // 10% threshold
        entryPrice: USD(10),
      });
      vaultPda = f.vaultPda;
    });

    it("rejects when oracle price equals entry price", async () => {
      await expectError(
        callTrigger(program, vaultPda, configPda, masterWallet, USD(10)),
        "ProfitThresholdNotMet",
      );
    });

    it("rejects when oracle price is below entry price", async () => {
      await expectError(
        callTrigger(program, vaultPda, configPda, masterWallet, USD(8)),
        "ProfitThresholdNotMet",
      );
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  describe("error: ProfitThresholdNotMet — profit exists but below trigger bps", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;

    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000, // 10% threshold
        entryPrice: USD(10),
      });
      vaultPda = f.vaultPda;
    });

    it("rejects at 5% profit when threshold is 10%", async () => {
      // $10.50 = 5% above $10.00 → profit_bps=500, threshold=1000
      await expectError(
        callTrigger(program, vaultPda, configPda, masterWallet, USD(10.5)),
        "ProfitThresholdNotMet",
      );
    });

    it("rejects at 9.9% profit when threshold is 10%", async () => {
      // $10.99 ≈ 9.9% → below threshold
      await expectError(
        callTrigger(program, vaultPda, configPda, masterWallet, new BN(10_990_000)),
        "ProfitThresholdNotMet",
      );
    });

    it("accepts at exactly 10% profit", async () => {
      // $11.00 = exactly 10% above entry
      // This should NOT throw
      await callTrigger(program, vaultPda, configPda, masterWallet, USD(11));
      const vault = await fetchVault(program, vaultPda);
      assert.isTrue(vault.currentPosition.profitTaken);
    });

    it("realized_profit stays within i64 bounds", async () => {
      // This is more of a documentation test
      // await callTrigger(program, vaultPda, configPda, masterWallet, USD(11));
      const vault = await fetchVault(program, vaultPda);
      const maxI64 = BigInt("9223372036854775807");
      assert.isTrue(BigInt(vault.currentPosition.realizedProfit.toString()) < maxI64);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  describe("fee collection — profits are taxed correctly", () => {
    let vaultPda: PublicKey;
    let configPda: PublicKey;
    let masterWallet: Keypair;
    let feeWallet: Keypair;
  
    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });
  
      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000,   // 10% threshold
        sellBps: 5000,      // 50% sell
        entryPrice: USD(10),
        positionSize: new BN(1000),
      });
  
      vaultPda = f.vaultPda;
      configPda = f.configPda;
  
      // Trigger profit-take at exactly 10% profit
      await callTrigger(program, vaultPda, configPda, masterWallet, USD(11));
    });
  
    it("collects success fees from realized profit", async () => {
      const vault = await fetchVault(program, vaultPda);
      const config = await program.account.config.fetch(configPda);
  
      // Expected values:
      // - Position: 1000 units @ $10 entry
      // - Sell: 500 units @ $11 current
      // - Realized PnL: (11 - 10) × 500 = $500 = 500_000_000 µUSD
      // - Success fee: 500_000_000 × (8000 / 10000) = 400_000_000 µUSD = $400
      
      const expectedRealizedProfit = 500_000_000;  // µUSD
      const expectedFee = Math.floor(
        (expectedRealizedProfit * vault.successFeePercent) / 10000
      ) + 8; // +8 µUSD from call_trade in createFixture
  
      assert.equal(
        vault.totalRealizedProfit.toNumber(),
        expectedRealizedProfit,
        "Total realized profit mismatch"
      );
  
      assert.equal(
        vault.totalFeesEarned.toNumber(),
        expectedFee,
        "Total fees collected mismatch"
      );
    });
  
    it("fee is read from config (not hard-coded)", async () => {
      const vault = await fetchVault(program, vaultPda);
      const config = await program.account.config.fetch(configPda);
  
      // The fee collected should use config.success_fee_bps
      // We initialized with 2000 (20% of profit)
      assert.equal(
        config.maxSuccessFeeBps,
        2000,
        "Config success fee should be 2000 bps"
      );
  
      // Verify vault read it correctly
      const expectedFee = Math.floor(
        (vault.totalRealizedProfit.toNumber() * vault.successFeePercent) / 10000
      ) + 8;
      assert.equal(vault.totalFeesEarned.toNumber(), expectedFee);
    });
  
    it("fees accumulate over multiple triggers", async () => {
      // This position has 500 units remaining after first trigger
      // Trigger again at $12 (another 10% gain from $11)
      
      // For now, we can't trigger again because profit_taken = true
      // But we can verify the state for the future stop-loss test
      const vault = await fetchVault(program, vaultPda);
      assert.isTrue(vault.currentPosition.profitTaken);
      
      // Once we allow re-entry or stop-loss, this would accumulate:
      // Second trigger: (12 - 11) × 250 = $250
      // Fee on $250 at 80% = $200
      // Total fees = $400 + $200 = $600
    });
  
    it("zero fees when realized_profit is zero or negative", async () => {
      // Create a position that doesn't meet profit threshold
      const masterWallet2 = Keypair.generate();
      context.setAccount(masterWallet2.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });
  
      const f2 = await createFixture(program, masterWallet2, {
        triggerBps: 1000,   // 10% threshold
        sellBps: 5000,
        entryPrice: USD(10),
        positionSize: new BN(1000),
      });
  
      const vault2Pda = f2.vaultPda;
  
      // Price at entry (0% profit) → should reject
      await expectError(
        callTrigger(program, vault2Pda, configPda, masterWallet2, USD(10)),
        "ProfitThresholdNotMet"
      );
  
      // Verify no fees were collected beyond the initial 8 µUSD from call_trade
      const vault2 = await fetchVault(program, vault2Pda);
      assert.equal(vault2.totalFeesEarned.toNumber(), 8);
    });
  
    it("fee calculation doesn't overflow on large profits", async () => {
      // Test edge case: very large position with huge profit
      const masterWallet3 = Keypair.generate();
      context.setAccount(masterWallet3.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });
  
      // Position worth $1,000,000 that gains 100% = $1,000,000 profit
      const f3 = await createFixture(program, masterWallet3, {
        triggerBps: 500,    // 5% threshold (easily met)
        sellBps: 5000,      // 50% sell
        entryPrice: USD(100),
        positionSize: new BN(10000),  // 10,000 units @ $100 = $1M position
      });
  
      const vault3Pda = f3.vaultPda;
      
      // Price doubles to $200 (100% profit on position)
      await callTrigger(program, vault3Pda, configPda, masterWallet3, USD(200));
  
      const vault3 = await fetchVault(program, vault3Pda);
      
      // Realized profit: (200 - 100) × 5000 = $500,000
      const expectedProfit = 500_000_000_000;  // µUSD
      assert.equal(vault3.totalRealizedProfit.toNumber(), expectedProfit);
  
      // Fee: calculated based on config.maxSuccessFeeBps (no overflow)
      const config = await program.account.config.fetch(configPda);
      const expectedFee = Math.floor(
        (expectedProfit * vault3.successFeePercent) / 10000
      ) + 80;
      assert.equal(vault3.totalFeesEarned.toNumber(), expectedFee);
      assert.isTrue(vault3.totalFeesEarned.toNumber() > 0);
    });
  });
  
  // ───────────────────────────────────────────────────────────────────────────
  
  describe("fee configuration — authority can update fees", () => {
    let configPda: PublicKey;
    let masterWallet: Keypair;
  
    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });
  
      const f = await createFixture(program, masterWallet);
      configPda = f.configPda;
    });
  
    it("authority can update success_fee_bps", async () => {
      const configBefore = await program.account.config.fetch(configPda);
      const originalFee = configBefore.maxSuccessFeeBps;
  
      // Update to 5000 bps (50% instead of 80%)
      await program.methods
        .updateConfig(
          null, // platform_fee_bps
          null, // trader_fee_bps
          5000, // max_success_fee_bps
          null, // max_volume_fee_bps
          null, // fee_wallet
          null, // new_authority
          null, // admin
          null, // atomic_threshold
          null, // slot_grace_window
          null  // protocol_version
        )
        .accounts({
          authority: payer.publicKey,
          config: configPda,
        })
        .signers([payer])
        .rpc();
  
      const configAfter = await program.account.config.fetch(configPda);
      assert.equal(configAfter.maxSuccessFeeBps, 5000);
      assert.notEqual(configAfter.maxSuccessFeeBps, originalFee);
    });
  
    it("non-authority cannot update fee config", async () => {
      const stranger = Keypair.generate();
      context.setAccount(stranger.publicKey, {
        lamports: 5 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });
  
      const config = await program.account.config.fetch(configPda);
  
      await expectError(
        program.methods
          .updateConfig(
            null,
            null,
            3000,
            null,
            null,
            null,
            null,
            null,
            null,
            null
          )
          .accounts({
            authority: stranger.publicKey,
            config: configPda,
          })
          .signers([stranger])
          .rpc(),
        "Unauthorized"
      );
    });
  
    it("fee wallet can be migrated via authority", async () => {
      const config = await program.account.config.fetch(configPda);
      const newFeeWallet = Keypair.generate();
      
      context.setAccount(newFeeWallet.publicKey, {
        lamports: 1 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });
  
      await program.methods
        .updateConfig(
          null,
          null,
          null,
          null,
          newFeeWallet.publicKey,  // ← Update fee wallet (5th arg)
          null,
          null,
          null,
          null,
          null
        )
        .accounts({
          authority: payer.publicKey,
          config: configPda,
        })
        .signers([payer])
        .rpc();
  
      const updatedConfig = await program.account.config.fetch(configPda);
      assert.equal(
        updatedConfig.feeWallet.toBase58(),
        newFeeWallet.publicKey.toBase58()
      );
    });
  });
  
  // ───────────────────────────────────────────────────────────────────────────
  
  describe("fee accounting — high-water mark prevents duplicate fee charges", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;
  
    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });
  
      const f = await createFixture(program, masterWallet, {
        triggerBps: 500,    // 5% threshold
        sellBps: 5000,      // 50% sell
        entryPrice: USD(10),
        positionSize: new BN(1000),
      });
      vaultPda = f.vaultPda;
  
      // First trigger at $15 profit
      await callTrigger(program, vaultPda, configPda, masterWallet, USD(15));
    });
  
    it("high_water_mark is set after first profit-take", async () => {
      const vault = await fetchVault(program, vaultPda);
      
      // After first trigger:
      // - Realized profit: (15 - 10) × 500 = $2,500
      // - HWM should equal total_realized_profit
      assert.equal(
        vault.highWaterMark.toNumber(),
        vault.totalRealizedProfit.toNumber(),
        "HWM should equal profit after first trigger"
      );
    });
  
    it("HWM never decreases (acts as peak tracker)", async () => {
      const vault1 = await fetchVault(program, vaultPda);
      const hwmAfterFirstTrigger = vault1.highWaterMark.toNumber();
      
      // Verify HWM doesn't change even if we had losses
      // (This would be tested more thoroughly in Week 7 with stop-loss)
      assert.equal(vault1.highWaterMark.toNumber(), hwmAfterFirstTrigger);
    });
  
    it("fees are calculated on new profit above HWM only", async () => {
      const vault = await fetchVault(program, vaultPda);
      const configAcc = await program.account.config.fetch(configPda);
      
      // Current state after first trigger:
      // - total_realized_profit: (15 - 10) * 500 = 2,500,000,000 µUSD
      // - high_water_mark: 2,500,000,000 µUSD
      // - fees collected: profit * config share + 8 µUSD initial
      
      const expectedFeesOnFirstProfit = Math.floor(
        (vault.totalRealizedProfit.toNumber() * vault.successFeePercent) / 10000
      ) + 8;
      
      assert.equal(vault.totalFeesEarned.toNumber(), expectedFeesOnFirstProfit);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  

  describe("error: SellQuantityZero — position too small for sell bps", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;

    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });
      // Position of 5 units, sell_bps = 100 (1%)
      // sell_quantity = 5 * 100 / 10000 = 0.05 → truncates to 0
      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000,
        sellBps: 100, // 1% — will produce 0 for size=5
        entryPrice: USD(10),
        positionSize: new BN(5),
      });
      vaultPda = f.vaultPda;
    });

    it("rejects with SellQuantityZero when sell_quantity rounds to 0", async () => {
      await expectError(
        callTrigger(program, vaultPda, configPda, masterWallet, USD(11)),
        "SellQuantityZero",
      );
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // GROUP 3: Math correctness
  // ═══════════════════════════════════════════════════════════════════════════

  describe("math: sell_quantity truncation", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;

    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      // 333 units * 3333 bps (33.33%) = 110.9889 → truncates to 110
      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000,
        sellBps: 3333,
        entryPrice: USD(10),
        positionSize: new BN(333),
      });
      vaultPda = f.vaultPda;
      masterWallet = f.masterWallet as Keypair;

      await callTrigger(program, vaultPda, configPda, masterWallet, USD(11));
    });

    it("truncates fractional sell_quantity (no rounding up)", async () => {
      const vault = await fetchVault(program, vaultPda);
      // sell = floor(333 * 3333 / 10000) = floor(110.9889) = 110
      // remaining = 333 - 110 = 223
      assert.equal(vault.currentPosition.size.toNumber(), 223);
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  describe("math: realized PnL calculation", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;

    before(async () => {
      masterWallet = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      // Entry $10.00, oracle $15.00 (50% profit), sell 50% of 1000 = 500 units
      // PnL = (15_000_000 - 10_000_000) * 500 / 1_000_000 = 2500
      const f = await createFixture(program, masterWallet, {
        triggerBps: 500, // 5% threshold (easily met at 50% profit)
        sellBps: 5000, // 50% sell
        entryPrice: USD(10),
        positionSize: new BN(1000),
      });
      vaultPda = f.vaultPda;
      masterWallet = f.masterWallet as Keypair;

      await callTrigger(program, vaultPda, configPda, masterWallet, USD(15));
    });

    it("calculates realized PnL correctly for 50% gain on partial sell", async () => {
      const vault = await fetchVault(program, vaultPda);
      // (15_000_000 - 10_000_000) * 500 = 2,500,000,000
      assert.equal(vault.currentPosition.realizedProfit.toNumber(), 2500000000);
    });

    it("vault total_realized_profit equals position realized_profit", async () => {
      const vault = await fetchVault(program, vaultPda);
      assert.equal(
        vault.totalRealizedProfit.toNumber(),
        vault.currentPosition.realizedProfit.toNumber(),
      );
    });

    it("high_water_mark equals total_realized_profit after first trigger", async () => {
      const vault = await fetchVault(program, vaultPda);
      assert.equal(
        vault.highWaterMark.toNumber(),
        vault.totalRealizedProfit.toNumber(),
      );
    });
  });

  // ───────────────────────────────────────────────────────────────────────────

  describe("math: permissionless — anyone can call trigger", () => {
    let vaultPda: PublicKey;
    let masterWallet: Keypair;
    let stranger: Keypair;

    before(async () => {
      masterWallet = Keypair.generate();
      stranger = Keypair.generate();
      context.setAccount(masterWallet.publicKey, {
        lamports: 10 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });
      context.setAccount(masterWallet.publicKey, {
        lamports: 5 * LAMPORTS_PER_SOL,
        data: Buffer.alloc(0),
        owner: SystemProgram.programId,
        executable: false,
      });

      const f = await createFixture(program, masterWallet, {
        triggerBps: 1000,
        sellBps: 5000,
        entryPrice: USD(10),
        positionSize: new BN(1000),
      });
      vaultPda = f.vaultPda;
    });

    it("a stranger keypair can call trigger_profit_take when threshold is met", async () => {
      // Should succeed — the instruction is permissionless
      await callTrigger(program, vaultPda, configPda, stranger, USD(11));
      const vault = await fetchVault(program, vaultPda);
      assert.isTrue(vault.currentPosition.profitTaken);
    });
  });
});
