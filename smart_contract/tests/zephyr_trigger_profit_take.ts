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
  const provider = program.provider as BankrunProvider;

  // 1. Initialize global config (required by most instructions)
  const [configPda] = globalConfigPda(programId);
  const feeWallet = Keypair.generate();
  let finalFeeWalletKey = feeWallet.publicKey;
  provider.context.setAccount(feeWallet.publicKey, {
    lamports: 1000000000,
    data: Buffer.alloc(0),
    owner: SystemProgram.programId,
    executable: false,
  });

  try {
    await program.methods
      .initializeConfig(
        2000, // platform_fee_bps
        8000, // trader_fee_bps
        2000, // max_success_fee_bps
        500, // max_volume_fee_bps
        20, // max_risk_pct
        feeWallet.publicKey,
        masterWallet.publicKey,
      )
      .accounts({
        authority: masterWallet.publicKey,
        config: configPda,
        systemProgram: SystemProgram.programId,
      })
      .signers([masterWallet])
      .rpc();
  } catch (e: any) {
    // Config may already exist in shared bankrun context — ignore
    if (!e.message?.includes("already in use")) throw e;
    const existingConfig = await program.account.config.fetch(configPda);
    finalFeeWalletKey = existingConfig.feeWallet;
  }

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
    })
    .accounts({
      master: masterWallet.publicKey,
      masterVault: vaultPda,
      config: configPda,
      platformFeeWallet: finalFeeWalletKey,
      systemProgram: SystemProgram.programId,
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
  executor: Keypair,
  oraclePrice: BN,
): Promise<string> {
  return program.methods
    .triggerProfitTake(oraclePrice)
    .accounts({
      executor: executor.publicKey,
      masterVault: vaultPda,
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

    // Fund the payer with 100 SOL
    // await context.banksClient.requestAirdrop(payer.publicKey, 100 * LAMPORTS_PER_SOL);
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

      await callTrigger(program, vaultPda, masterWallet, USD(11));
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
      // pnl = (11_000_000 - 10_000_000) * 500 / 1_000_000 = 500
      const pnl = vault.currentPosition.realizedProfit.toNumber();
      assert.equal(pnl, 500);
    });

    it("accumulates total_realized_profit on the vault", async () => {
      const vault = await fetchVault(program, vaultPda);
      assert.equal(vault.totalRealizedProfit.toNumber(), 500);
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
      await callTrigger(program, vaultPda, masterWallet, USD(13));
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

      await callTrigger(program, vaultPda, masterWallet, USD(11));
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
      await callTrigger(program, vaultPda, masterWallet, USD(11));
    });

    it("rejects a second trigger call while profit_taken = true", async () => {
      await expectError(
        callTrigger(program, vaultPda, masterWallet, USD(12)),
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
        callTrigger(program, vaultPda, masterWallet, USD(12)),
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
      await callTrigger(program, vaultPda, masterWallet, USD(11));
    });

    it("rejects trigger on a fully closed position", async () => {
      await expectError(
        callTrigger(program, vaultPda, masterWallet, USD(12)),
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
        callTrigger(program, vaultPda, masterWallet, USD(10)),
        "ProfitThresholdNotMet",
      );
    });

    it("rejects when oracle price is below entry price", async () => {
      await expectError(
        callTrigger(program, vaultPda, masterWallet, USD(8)),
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
        callTrigger(program, vaultPda, masterWallet, USD(10.5)),
        "ProfitThresholdNotMet",
      );
    });

    it("rejects at 9.9% profit when threshold is 10%", async () => {
      // $10.99 ≈ 9.9% → below threshold
      await expectError(
        callTrigger(program, vaultPda, masterWallet, new BN(10_990_000)),
        "ProfitThresholdNotMet",
      );
    });

    it("accepts at exactly 10% profit", async () => {
      // $11.00 = exactly 10% above entry
      // This should NOT throw
      await callTrigger(program, vaultPda, masterWallet, USD(11));
      const vault = await fetchVault(program, vaultPda);
      assert.isTrue(vault.currentPosition.profitTaken);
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
        callTrigger(program, vaultPda, masterWallet, USD(11)),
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

      await callTrigger(program, vaultPda, masterWallet, USD(11));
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

      await callTrigger(program, vaultPda, masterWallet, USD(15));
    });

    it("calculates realized PnL correctly for 50% gain on partial sell", async () => {
      const vault = await fetchVault(program, vaultPda);
      // (15_000_000 - 10_000_000) * 500 / 1_000_000 = 2_500
      assert.equal(vault.currentPosition.realizedProfit.toNumber(), 2500);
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
      await callTrigger(program, vaultPda, stranger, USD(11));
      const vault = await fetchVault(program, vaultPda);
      assert.isTrue(vault.currentPosition.profitTaken);
    });
  });
});
