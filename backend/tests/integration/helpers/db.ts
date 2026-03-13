// backend/tests/integration/helpers/db.ts
//
// Test database helpers.
//
// Uses TEST_DATABASE_URL (a separate DB from dev/prod) so integration tests
// never touch the development database.
//
// Cleanup helpers delete only rows created during the test run, identified
// by the RUN_ID prefix on their wallet addresses / IDs.

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../../src/generated/prisma/client";
import pg from "pg";
import { master, copier, masterVaultPda, copierVaultPda } from "../setup.integration.test";

// ─── Test database client ─────────────────────────────────────────────────────

const testConnectionString = process.env.TEST_DATABASE_URL;
if (!testConnectionString) {
  throw new Error(
    "TEST_DATABASE_URL is not set.\n" +
      "Create a .env.test file with TEST_DATABASE_URL=postgresql://...zephyr_test\n" +
      "then run: npm run test:integration",
  );
}

const testPool = new pg.Pool({
  connectionString: testConnectionString,
  ssl: testConnectionString.includes("localhost") ? false : { rejectUnauthorized: false },
});

export const testPrisma = new PrismaClient({
  adapter: new PrismaPg(testPool),
});

// ─── Seed helpers ─────────────────────────────────────────────────────────────

/**
 * Ensure the User rows exist for master and copier wallets.
 * These are prerequisites for MasterExecutionVault and CopierVault foreign keys.
 */
export async function ensureTestUsers(): Promise<void> {
  await testPrisma.user.upsert({
    where: { walletAddress: master.publicKey.toBase58() },
    update: {},
    create: {
      walletAddress: master.publicKey.toBase58(),
      displayName: "Integration Test Master",
      isMaster: true,
    },
  });

  await testPrisma.user.upsert({
    where: { walletAddress: copier.publicKey.toBase58() },
    update: {},
    create: {
      walletAddress: copier.publicKey.toBase58(),
      displayName: "Integration Test Copier",
    },
  });
}

/**
 * Upsert a MasterExecutionVault row for the test master wallet.
 * Mirrors what MasterVaultService.createOrUpdateMasterVault() would write.
 * Called before tests that need a DB row to exist.
 */
export async function upsertTestMasterVault() {
  return testPrisma.masterExecutionVault.upsert({
    where: { masterWallet: master.publicKey.toBase58() },
    update: { updatedAt: new Date() },
    create: {
      vaultPda: masterVaultPda.toBase58(),
      masterWallet: master.publicKey.toBase58(),
      programId: process.env.PROGRAM_ID ?? "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
      bump: 255, // placeholder — real bump from chain is asserted separately
    },
  });
}

/**
 * Upsert a CopierVault row for the test copier wallet.
 */
export async function upsertTestCopierVault(masterVaultId: string) {
  return testPrisma.copierVault.upsert({
    where: { vaultPda: copierVaultPda.toBase58() },
    update: { updatedAt: new Date() },
    create: {
      vaultPda: copierVaultPda.toBase58(),
      copierWallet: copier.publicKey.toBase58(),
      masterExecutionVaultId: masterVaultId,
      masterExecutionVaultPda: masterVaultPda.toBase58(),
      programId: process.env.PROGRAM_ID ?? "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
      bump: 255,
      maxLossPct: 80,
      maxTradeSizePct: 100,
      maxDrawdownPct: 80,
    },
  });
}

// ─── Cleanup helpers ──────────────────────────────────────────────────────────
//
// Called in after() hooks. Deletes test rows in FK-safe order.
// Only touches rows belonging to the integration test wallets.

export async function cleanupTierHistory(): Promise<void> {
  const vault = await testPrisma.masterExecutionVault.findUnique({
    where: { masterWallet: master.publicKey.toBase58() },
    select: { id: true },
  });
  if (!vault) return;

  await testPrisma.tierHistoryEntry.deleteMany({
    where: { masterExecutionVaultId: vault.id },
  });
}

export async function cleanupPerformanceSnapshots(): Promise<void> {
  const vault = await testPrisma.masterExecutionVault.findUnique({
    where: { masterWallet: master.publicKey.toBase58() },
    select: { id: true },
  });
  if (!vault) return;

  await testPrisma.performanceSnapshot.deleteMany({
    where: { masterExecutionVaultId: vault.id },
  });
}

export async function cleanupAllTestData(): Promise<void> {
  // Order: child tables first, then parent tables

  await cleanupTierHistory();
  await cleanupPerformanceSnapshots();

  await testPrisma.trade.deleteMany({
    where: { vaultPda: { in: [masterVaultPda.toBase58(), copierVaultPda.toBase58()] } },
  });

  await testPrisma.copierVault.deleteMany({
    where: { vaultPda: copierVaultPda.toBase58() },
  });

  await testPrisma.masterExecutionVault.deleteMany({
    where: { masterWallet: master.publicKey.toBase58() },
  });

  await testPrisma.user.deleteMany({
    where: {
      walletAddress: {
        in: [master.publicKey.toBase58(), copier.publicKey.toBase58()],
      },
    },
  });
}

/** Disconnect the test DB pool. Call once in the global after() hook. */
export async function disconnectTestDb(): Promise<void> {
  await testPrisma.$disconnect();
  await testPool.end();
}
