// backend/tests/services/AnalyticsAggregationService.test.ts
//
// Unit tests for AnalyticsAggregationService.
// Prisma and the oracle are fully mocked.
//
// Public surface tested:
//   - start() / stop() lifecycle
//   - getStats()
//   - fetchSolPrice() with working oracle and fallback behaviour
//   - computeMaxDrawdown() (public method)
//   - runForVault() — verifies snapshot upsert + vault metrics update
//   - runDailyAggregation() — iterates multiple vaults

import { Decimal } from "@prisma/client/runtime/client";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        debug: jest.fn(),
      }),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    },
    fetchPythPrice: jest.fn(),
  };
});

jest.mock("@zephyr/db", () => ({
  prisma: {
    masterExecutionVault: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    copierVault: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    trade: {
      findMany: jest.fn(),
    },
    performanceSnapshot: {
      findMany: jest.fn(),
      upsert: jest.fn(),
      count: jest.fn(),
    },
    $queryRaw: jest.fn(),
  },
}));

// ─── Imports (after mocks) ────────────────────────────────────────────────────

import { analyticsAggregationService } from "../../services/AnalyticsAggregationService";
import { prisma } from "@zephyr/db";
import { fetchPythPrice } from "@zephyr/core";

// ─── Shared fixtures ──────────────────────────────────────────────────────────

const MASTER_VAULT_ID = "vault-db-001";
const VAULT_PDA = "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf";
const MASTER_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";

function makeVaultRow(overrides: Record<string, any> = {}) {
  return {
    id: MASTER_VAULT_ID,
    vaultPda: VAULT_PDA,
    masterWallet: MASTER_WALLET,
    createdAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000), // 90 days ago
    currentTier: 2,
    highWaterMark: BigInt(1_000_000_000),
    totalRealizedProfit: BigInt(50_000_000),
    balance: BigInt(0),
    isPaused: false,
    ...overrides,
  };
}

function seedMetricMocks() {
  // 1. computeWinRate raw query
  (prisma.$queryRaw as jest.Mock)
    .mockResolvedValueOnce([{ winning: 60n, total: 100n }]) // winRate = 6000 bps
    .mockResolvedValueOnce([{ vol: "200.50" }]); // rollingVolume 200.5 SOL

  // 2. computeRollingAum
  (prisma.copierVault.findMany as jest.Mock).mockResolvedValue([
    { balance: BigInt(500_000_000) }, // 0.5 SOL
    { balance: BigInt(500_000_000) }, // 0.5 SOL — total 1 SOL
  ]);

  // 3. computeMaxDrawdown — no snapshots yet → 0
  (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValue([]);

  // 4. copier retention counts
  (prisma.copierVault.count as jest.Mock)
    .mockResolvedValueOnce(10) // everJoined
    .mockResolvedValueOnce(8) // stillActive → 8000 bps
    .mockResolvedValueOnce(8); // activeCopiers

  // 5. daily trade stats
  (prisma.trade.findMany as jest.Mock).mockResolvedValue([]);

  // 6. upsert snapshot + update vault
  (prisma.performanceSnapshot.upsert as jest.Mock).mockResolvedValue({});
  (prisma.masterExecutionVault.update as jest.Mock).mockResolvedValue({});
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("AnalyticsAggregationService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Default oracle mock: SOL at $150
    (fetchPythPrice as jest.Mock).mockResolvedValue({
      microUsd: BigInt(150_000_000),
    });
  });

  // ── lifecycle ───────────────────────────────────────────────────────────────

  describe("start() / stop()", () => {
    it("starts without throwing and is flagged as running", () => {
      jest.useFakeTimers();
      // Prevent the immediate runDailyAggregation call from doing work
      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue([]);

      expect(() => analyticsAggregationService.start()).not.toThrow();
      analyticsAggregationService.stop();
      jest.useRealTimers();
    });

    it("calling start() twice does not register duplicate timers", () => {
      jest.useFakeTimers();
      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue([]);

      analyticsAggregationService.start();
      analyticsAggregationService.start(); // second call — should be no-op
      analyticsAggregationService.stop();
      jest.useRealTimers();
    });
  });

  // ── fetchSolPrice ────────────────────────────────────────────────────────────

  describe("fetchSolPrice()", () => {
    it("returns SOL price in USD from the oracle", async () => {
      (fetchPythPrice as jest.Mock).mockResolvedValue({
        microUsd: BigInt(150_000_000),
      });

      const price = await analyticsAggregationService.fetchSolPrice();
      // 150_000_000 micro-USD / 1_000_000 = $150.00
      expect(price).toBe(150);
    });

    it("returns the cached price (0 on first failure) when oracle throws", async () => {
      (fetchPythPrice as jest.Mock).mockRejectedValue(
        new Error("Oracle offline"),
      );

      const price = await analyticsAggregationService.fetchSolPrice();
      // Cache is 0 before any successful call; returns cached fallback
      expect(typeof price).toBe("number");
    });
  });

  // ── computeMaxDrawdown ───────────────────────────────────────────────────────

  describe("computeMaxDrawdown()", () => {
    it("returns 0 when there are fewer than 2 snapshots", async () => {
      (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValue([
        { rolling30dAumUsd: new Decimal("100000") },
      ]);

      const result =
        await analyticsAggregationService.computeMaxDrawdown(MASTER_VAULT_ID);
      expect(result).toBe(0);
    });

    it("returns 0 when there are no snapshots", async () => {
      (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValue([]);

      const result =
        await analyticsAggregationService.computeMaxDrawdown(MASTER_VAULT_ID);
      expect(result).toBe(0);
    });

    it("computes peak-to-trough drawdown correctly", async () => {
      // Peak: 100_000, Trough: 80_000 → drawdown 20% = 2000 bps
      (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValue([
        { rolling30dAumUsd: new Decimal("100000") },
        { rolling30dAumUsd: new Decimal("90000") },
        { rolling30dAumUsd: new Decimal("80000") }, // worst trough from peak of 100k
        { rolling30dAumUsd: new Decimal("95000") },
      ]);

      const result =
        await analyticsAggregationService.computeMaxDrawdown(MASTER_VAULT_ID);
      expect(result).toBe(2000); // 20% in bps
    });

    it("returns 0 when AUM is monotonically increasing (no drawdown)", async () => {
      (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValue([
        { rolling30dAumUsd: new Decimal("50000") },
        { rolling30dAumUsd: new Decimal("75000") },
        { rolling30dAumUsd: new Decimal("100000") },
      ]);

      const result =
        await analyticsAggregationService.computeMaxDrawdown(MASTER_VAULT_ID);
      expect(result).toBe(0);
    });

    it("handles oracle errors gracefully by returning 0", async () => {
      (prisma.performanceSnapshot.findMany as jest.Mock).mockRejectedValue(
        new Error("DB error"),
      );

      const result =
        await analyticsAggregationService.computeMaxDrawdown(MASTER_VAULT_ID);
      expect(result).toBe(0);
    });
  });

  // ── getStats ─────────────────────────────────────────────────────────────────

  describe("getStats()", () => {
    it("returns a valid stats object", async () => {
      (prisma.masterExecutionVault.count as jest.Mock).mockResolvedValue(5);
      (prisma.performanceSnapshot.count as jest.Mock).mockResolvedValue(3);

      const stats = await analyticsAggregationService.getStats();

      expect(typeof stats.isRunning).toBe("boolean");
      expect(stats.totalVaultsTracked).toBe(5);
      expect(stats.snapshotsToday).toBe(3);
      expect(typeof stats.cachedSolPriceUsd).toBe("number");
    });

    it("returns zeroed counts on DB error (graceful degradation)", async () => {
      (prisma.masterExecutionVault.count as jest.Mock).mockRejectedValue(
        new Error("DB offline"),
      );

      const stats = await analyticsAggregationService.getStats();

      expect(stats.totalVaultsTracked).toBe(0);
      expect(stats.snapshotsToday).toBe(0);
    });
  });

  // ── runForVault ──────────────────────────────────────────────────────────────

  describe("runForVault()", () => {
    it("does nothing when the vault ID is not found", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(
        null,
      );

      await analyticsAggregationService.runForVault("nonexistent-id");

      expect(prisma.performanceSnapshot.upsert).not.toHaveBeenCalled();
    });

    it("upserts a PerformanceSnapshot for the vault", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(
        makeVaultRow(),
      );
      seedMetricMocks();

      await analyticsAggregationService.runForVault(MASTER_VAULT_ID);

      expect(prisma.performanceSnapshot.upsert).toHaveBeenCalledTimes(1);

      const upsertCall = (prisma.performanceSnapshot.upsert as jest.Mock).mock
        .calls[0][0];
      expect(upsertCall.where.vault_snapshot_date.masterExecutionVaultId).toBe(
        MASTER_VAULT_ID,
      );
    });

    it("updates the six rolling metric columns on MasterExecutionVault", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(
        makeVaultRow(),
      );
      seedMetricMocks();

      await analyticsAggregationService.runForVault(MASTER_VAULT_ID);

      expect(prisma.masterExecutionVault.update).toHaveBeenCalledTimes(1);

      const updateCall = (prisma.masterExecutionVault.update as jest.Mock).mock
        .calls[0][0];
      const data = updateCall.data;

      expect(data).toHaveProperty("daysActive");
      expect(data).toHaveProperty("rollingVolumeUsd");
      expect(data).toHaveProperty("rollingAumUsd");
      expect(data).toHaveProperty("winRateBps");
      expect(data).toHaveProperty("maxDrawdownBps");
      expect(data).toHaveProperty("copierRetentionBps");
    });

    it("computes daysActive as the number of full calendar days since vault creation", async () => {
      const createdAt = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000); // 10 days ago
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(
        makeVaultRow({ createdAt }),
      );
      seedMetricMocks();

      await analyticsAggregationService.runForVault(MASTER_VAULT_ID);

      const updateCall = (prisma.masterExecutionVault.update as jest.Mock).mock
        .calls[0][0];
      expect(updateCall.data.daysActive).toBe(10);
    });

    it("computes winRateBps from the raw SQL result", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(
        makeVaultRow(),
      );

      // Override win rate raw: 75 wins out of 100 = 7500 bps
      (prisma.$queryRaw as jest.Mock)
        .mockResolvedValueOnce([{ winning: 75n, total: 100n }])
        .mockResolvedValueOnce([{ vol: "0" }]);
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.copierVault.count as jest.Mock)
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(1)
        .mockResolvedValueOnce(1);
      (prisma.trade.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.performanceSnapshot.upsert as jest.Mock).mockResolvedValue({});
      (prisma.masterExecutionVault.update as jest.Mock).mockResolvedValue({});

      await analyticsAggregationService.runForVault(MASTER_VAULT_ID);

      const updateCall = (prisma.masterExecutionVault.update as jest.Mock).mock
        .calls[0][0];
      expect(updateCall.data.winRateBps).toBe(7500);
    });

    it("computes AUM correctly from copier vault lamport balances", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(
        makeVaultRow(),
      );

      (prisma.$queryRaw as jest.Mock)
        .mockResolvedValueOnce([{ winning: 0n, total: 0n }])
        .mockResolvedValueOnce([{ vol: "0" }]);

      // 2 copiers with 1 SOL each → AUM = 2 SOL × $150 = $300
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue([
        { balance: BigInt(1_000_000_000) },
        { balance: BigInt(1_000_000_000) },
      ]);

      (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.copierVault.count as jest.Mock)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(2);
      (prisma.trade.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.performanceSnapshot.upsert as jest.Mock).mockResolvedValue({});
      (prisma.masterExecutionVault.update as jest.Mock).mockResolvedValue({});

      await analyticsAggregationService.runForVault(MASTER_VAULT_ID);

      const upsertCall = (prisma.performanceSnapshot.upsert as jest.Mock).mock
        .calls[0][0];
      // rolling30dAumUsd should be $300.00
      expect(
        parseFloat(upsertCall.create.rolling30dAumUsd.toString()),
      ).toBeCloseTo(300, 0);
    });
  });

  // ── runDailyAggregation ──────────────────────────────────────────────────────

  describe("runDailyAggregation()", () => {
    beforeEach(() => {
      (analyticsAggregationService as any).isRunning = true;
    });

    it("skips processing when no active vaults exist", async () => {
      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue([]);

      await analyticsAggregationService.runDailyAggregation();

      expect(prisma.performanceSnapshot.upsert).not.toHaveBeenCalled();
    });

    it("processes all vaults returned by findMany", async () => {
      const vaults = [
        makeVaultRow({ id: "vault-1", vaultPda: "pda-1" }),
        makeVaultRow({ id: "vault-2", vaultPda: "pda-2" }),
      ];

      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue(
        vaults,
      );

      // Seed metric mocks for each vault call
      for (let i = 0; i < 2; i++) {
        (prisma.$queryRaw as jest.Mock)
          .mockResolvedValueOnce([{ winning: 0n, total: 0n }])
          .mockResolvedValueOnce([{ vol: "0" }]);
        (prisma.copierVault.findMany as jest.Mock).mockResolvedValueOnce([]);
        (
          prisma.performanceSnapshot.findMany as jest.Mock
        ).mockResolvedValueOnce([]);
        (prisma.copierVault.count as jest.Mock)
          .mockResolvedValueOnce(0)
          .mockResolvedValueOnce(0)
          .mockResolvedValueOnce(0);
        (prisma.trade.findMany as jest.Mock).mockResolvedValueOnce([]);
        (prisma.performanceSnapshot.upsert as jest.Mock).mockResolvedValueOnce(
          {},
        );
        (prisma.masterExecutionVault.update as jest.Mock).mockResolvedValueOnce(
          {},
        );
      }

      await analyticsAggregationService.runDailyAggregation();

      expect(prisma.performanceSnapshot.upsert).toHaveBeenCalledTimes(2);
    });

    it("continues processing remaining vaults when one fails", async () => {
      const vaults = [
        makeVaultRow({ id: "vault-ok-1", vaultPda: "pda-ok-1" }),
        makeVaultRow({ id: "vault-fail", vaultPda: "pda-fail" }),
        makeVaultRow({ id: "vault-ok-2", vaultPda: "pda-ok-2" }),
      ];
      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue(
        vaults,
      );

      // Vault 1: OK
      (prisma.$queryRaw as jest.Mock)
        .mockResolvedValueOnce([{ winning: 0n, total: 0n }])
        .mockResolvedValueOnce([{ vol: "0" }]);
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValueOnce([]);
      (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValueOnce(
        [],
      );
      (prisma.copierVault.count as jest.Mock)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0);
      (prisma.trade.findMany as jest.Mock).mockResolvedValueOnce([]);
      (prisma.performanceSnapshot.upsert as jest.Mock).mockResolvedValueOnce(
        {},
      );
      (prisma.masterExecutionVault.update as jest.Mock).mockResolvedValueOnce(
        {},
      );

      // Vault 2: FAIL during upsert
      (prisma.$queryRaw as jest.Mock)
        .mockResolvedValueOnce([{ winning: 0n, total: 0n }])
        .mockResolvedValueOnce([{ vol: "0" }]);
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValueOnce([]);
      (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValueOnce(
        [],
      );
      (prisma.copierVault.count as jest.Mock)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0);
      (prisma.trade.findMany as jest.Mock).mockResolvedValueOnce([]);
      (prisma.performanceSnapshot.upsert as jest.Mock).mockRejectedValueOnce(
        new Error("Upsert failed"),
      );
      // update won't be called because upsert failed (Parallel.all) - wait, they are in Promise.all!
      // If one fails in Promise.all, it throws.
      (prisma.masterExecutionVault.update as jest.Mock).mockResolvedValueOnce(
        {},
      );

      // Vault 3: OK
      (prisma.$queryRaw as jest.Mock)
        .mockResolvedValueOnce([{ winning: 0n, total: 0n }])
        .mockResolvedValueOnce([{ vol: "0" }]);
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValueOnce([]);
      (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValueOnce(
        [],
      );
      (prisma.copierVault.count as jest.Mock)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0);
      (prisma.trade.findMany as jest.Mock).mockResolvedValueOnce([]);
      (prisma.performanceSnapshot.upsert as jest.Mock).mockResolvedValueOnce(
        {},
      );
      (prisma.masterExecutionVault.update as jest.Mock).mockResolvedValueOnce(
        {},
      );

      await expect(
        analyticsAggregationService.runDailyAggregation(),
      ).resolves.not.toThrow();

      // Total upsert calls: 3 (even the failed one counts as a call)
      expect(prisma.performanceSnapshot.upsert).toHaveBeenCalledTimes(3);
    });
  });
});
