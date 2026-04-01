// backend/tests/integration/analytics.integration.test.ts
//
// Integration tests for AnalyticsAggregationService against localnet + test DB.
//
// What these tests verify that unit tests CANNOT:
//   - AUM is computed from real lamport balances on the copier vault PDA
//   - runForVault() writes a PerformanceSnapshot row with the correct schema
//   - Upsert idempotency: calling runForVault() twice on the same day → 1 row
//   - snapshotDate is midnight UTC (date-only, no time component)
//   - copierRetentionBps = 10_000 when the single copier is still active
//
// This suite depends on the CopierVault being initialised on-chain.
// It can run independently of tier.integration.test.ts but shares the same
// localnet state (master vault, copier vault PDAs).

import { expect } from "chai";
import { describe, before, after, afterEach, it } from "node:test";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import {
  fundAllKeypairs,
  programAsCopier,
  master,
  copier,
  masterVaultPda,
  copierVaultPda,
  configPda,
  riskConfigPda,
  SystemProgram,
  fetchCopierVault,
} from "./setup.integration.test";
import {
  testPrisma,
  ensureTestUsers,
  upsertTestMasterVault,
  upsertTestCopierVault,
  cleanupPerformanceSnapshots,
  cleanupAllTestData,
  disconnectTestDb,
} from "./helpers/db";

import { analyticsAggregationService } from "../../services/AnalyticsAggregationService";

// ─── Suite
describe("AnalyticsAggregationService — integration (localnet + test DB)", () => {
  let masterVaultDbId: string;
  let snapshotId: string;

  // ── Global setup

  before(async () => {
    await fundAllKeypairs();
    await ensureTestUsers();

    const masterVault = await upsertTestMasterVault();
    masterVaultDbId = masterVault.id;

    await upsertTestCopierVault(masterVaultDbId);
  });

  after(async () => {
    await cleanupAllTestData();
    await disconnectTestDb();
  });

  // ── 1–2. CopierVault on-chain ───────────────────────────────────────────────

  it("1 — initialises CopierVault on-chain (idempotent)", async () => {
    const riskParams = {
      maxLossPct: 80,
      maxTradeSizePct: 100,
      maxDrawdownPct: 80,
    };

    try {
      await programAsCopier.methods
        .initializeCopierVault(riskParams, 0, 0, 0)
        .accountsPartial({
          copier: copier.publicKey,
          masterWallet: master.publicKey,
          masterVault: masterVaultPda,
          vault: copierVaultPda,
          config: configPda,
          riskConfig: riskConfigPda,
          systemProgram: SystemProgram.programId,
        })
        .signers([copier])
        .rpc();
    } catch (err: any) {
      if (!err.message.includes("already in use")) throw err;
    }

    const vault = await fetchCopierVault();
    expect(vault.copier.toBase58()).to.equal(copier.publicKey.toBase58());
    expect(vault.masterVault.toBase58()).to.equal(masterVaultPda.toBase58());
  });

  it("2 — deposits 1 SOL into copierVault so AUM > 0", async () => {
    const depositAmount = new BN(1 * LAMPORTS_PER_SOL);

    const vaultBefore = await fetchCopierVault();
    const balanceBefore = vaultBefore.balance as any;

    await programAsCopier.methods
      .deposit(depositAmount)
      .accountsPartial({
        copier: copier.publicKey,
        vault: copierVaultPda,
        config: configPda,
        riskConfig: riskConfigPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const vaultAfter = await fetchCopierVault();
    const gained = (vaultAfter.balance as any).sub(balanceBefore);
    expect(gained.toString()).to.equal(depositAmount.toString());

    // Manually sync DB balance since indexer isn't running in this test
    await testPrisma.copierVault.update({
      where: { vaultPda: copierVaultPda.toBase58() },
      data: { balance: BigInt(vaultAfter.balance.toString()) },
    });
  });

  // ── 3–7. runForVault assertions ─────────────────────────────────────────────

  it("3 — runForVault() writes a PerformanceSnapshot row to the DB", async () => {
    await analyticsAggregationService.runForVault(masterVaultDbId);

    const snapshots = await testPrisma.performanceSnapshot.findMany({
      where: { masterExecutionVaultId: masterVaultDbId },
    });

    expect(snapshots).to.have.lengthOf(1);
    snapshotId = snapshots[0].id;
  });

  it("4 — rollingAumUsd > 0 (sourced from real copier lamport balance)", async () => {
    const snap = await testPrisma.performanceSnapshot.findUniqueOrThrow({
      where: { id: snapshotId },
    });

    // 1 SOL deposited; price feed should give a positive USD value
    const aum = Number(snap.rolling30dAumUsd);
    expect(aum).to.be.greaterThan(0);
  });

  it("5 — winRateBps = 0 because no trades have been executed yet", async () => {
    const snap = await testPrisma.performanceSnapshot.findUniqueOrThrow({
      where: { id: snapshotId },
      select: { winRateBps: true },
    });

    expect(snap.winRateBps).to.equal(0);
  });

  it("6 — copierRetentionBps = 10_000 (1 copier joined, still active)", async () => {
    const snap = await testPrisma.performanceSnapshot.findUniqueOrThrow({
      where: { id: snapshotId },
      select: { copierRetentionBps: true },
    });

    // 1 copier ever joined, 1 still active → 10_000 bps = 100%
    expect(snap.copierRetentionBps).to.equal(10_000);
  });

  // ── 7. Upsert idempotency ───────────────────────────────────────────────────

  it("7 — calling runForVault() twice on the same day produces exactly 1 snapshot row", async () => {
    // Second call — must upsert, not insert
    await analyticsAggregationService.runForVault(masterVaultDbId);

    const count = await testPrisma.performanceSnapshot.count({
      where: { masterExecutionVaultId: masterVaultDbId },
    });

    expect(count).to.equal(1);
  });

  // ── 8. snapshotDate is midnight UTC ────────────────────────────────────────

  it("8 — snapshotDate is midnight UTC (date column, no time component)", async () => {
    const snap = await testPrisma.performanceSnapshot.findUniqueOrThrow({
      where: { id: snapshotId },
      select: { snapshotDate: true },
    });

    const d = new Date(snap.snapshotDate);

    // If Prisma returns a proper Date, time components should be zero (UTC midnight)
    expect(d.getUTCHours()).to.equal(0);
    expect(d.getUTCMinutes()).to.equal(0);
    expect(d.getUTCSeconds()).to.equal(0);
    expect(d.getUTCMilliseconds()).to.equal(0);
  });

  // ── 9. Cleanup verification ────────────────────────────────────────────────

  it("9 — cleanup removes all PerformanceSnapshot rows for this vault", async () => {
    await cleanupPerformanceSnapshots();

    const remaining = await testPrisma.performanceSnapshot.count({
      where: { masterExecutionVaultId: masterVaultDbId },
    });

    expect(remaining).to.equal(0);
  });
});
