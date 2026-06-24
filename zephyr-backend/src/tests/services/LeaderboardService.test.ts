// zephyr-backend/src/tests/services/LeaderboardService.test.ts

import { leaderboardService } from "../../services/LeaderboardService";
import { prisma } from "@zephyr/db";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    },
  };
});

jest.mock("@zephyr/db", () => ({
  Prisma: {
    join: (arr: any[]) => arr.join(","),
  },
  VaultType: { MASTER: "MASTER" },
  TradeType: { SELL: "SELL", PARTIAL_SELL: "PARTIAL_SELL" },
  prisma: {
    masterExecutionVault: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
    },
    performanceSnapshot: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    trade: {
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    copierVault: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    $queryRaw: jest.fn().mockResolvedValue([]),
  },
}));

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("LeaderboardService", () => {
  const MOCK_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";
  const MOCK_VAULT = {
    masterWallet: MOCK_WALLET,
    vaultPda: "vault-pda-1",
    currentTier: 3,
    rollingVolumeUsd: 1000000,
    winRateBps: 6500,
    maxDrawdownBps: 500,
    rollingAumUsd: 500000,
    totalRealizedProfit: 50000000000, // 50k USD in micro-USD
    totalDeposits: 200000,
    daysActive: 45,
    totalTrades: 120,
    copierRetentionBps: 9000,
    user: {
      walletAddress: MOCK_WALLET,
      displayName: "Top Trader",
      avatar: "https://avatar.url",
      isVerified: true,
    },
    _count: { copierVaults: 50 },
  };

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("getLeaderboard", () => {
    it("returns paginated and sorted traders", async () => {
      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue([MOCK_VAULT]);

      const result = await leaderboardService.getLeaderboard({
        period: "all",
        sort: "roi",
        page: 1,
        limit: 10,
      });

      expect(prisma.masterExecutionVault.findMany).toHaveBeenCalled();
      expect(result.traders).toHaveLength(1);
      expect(result.traders[0].masterWallet).toBe(MOCK_WALLET);
      expect(result.traders[0].tierLabel).toBe("Verified");
      expect(result.traders[0].rank).toBe(1);
    });

    it("filters by tier if provided", async () => {
      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue([]);

      await leaderboardService.getLeaderboard({
        period: "all",
        tier: 4,
        sort: "pnl",
        page: 1,
        limit: 10,
      });

      expect(prisma.masterExecutionVault.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ currentTier: 4 }),
        }),
      );
    });
  });

  describe("getSpotlight", () => {
    it("returns the top trader of the week", async () => {
      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue([
        {
          ...MOCK_VAULT,
          performanceSnapshots: [
            {
              dailyVolumeUsd: 10000,
              dailyTrades: 5,
              dailyWinningTrades: 4,
              maxDrawdownBps: 100,
              rolling30dAumUsd: 500000,
              copierRetentionBps: 9500,
            },
          ],
        },
      ]);

      const result = await leaderboardService.getSpotlight();

      expect(result.trader).not.toBeNull();
      expect(result.trader?.masterWallet).toBe(MOCK_WALLET);
      expect(result.highlights).toHaveLength(3);
    });

    it("returns null trader if no vaults found", async () => {
      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue([]);

      const result = await leaderboardService.getSpotlight();

      expect(result.trader).toBeNull();
      expect(result.highlights).toHaveLength(0);
    });
  });

  describe("getTraderRoiChart", () => {
    it("returns ROI intervals for a master wallet", async () => {
      (prisma.masterExecutionVault.findFirst as jest.Mock).mockResolvedValue({
        id: "vault-1",
        totalRealizedProfit: 50000000000,
        totalDeposits: 200000,
        rollingAumUsd: 500000,
      });
      (prisma.performanceSnapshot.findMany as jest.Mock).mockResolvedValue([
        {
          snapshotDate: new Date(),
          dailyVolumeUsd: 5000,
          dailyTrades: 2,
          dailyWinningTrades: 2,
          rolling30dAumUsd: 500000,
          winRateBps: 10000,
        },
      ]);

      const result = await leaderboardService.getTraderRoiChart(MOCK_WALLET);

      expect(result.intervals).toHaveLength(5); // ROI_CHECKPOINTS length
      expect(result.intervals[0]).toHaveProperty("roiPct");
    });

    it("returns empty intervals if vault not found", async () => {
      (prisma.masterExecutionVault.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await leaderboardService.getTraderRoiChart("unknown");

      expect(result.intervals).toHaveLength(0);
    });
  });

  describe("getAlphaSignals", () => {
    it("returns aggregated protocol signals", async () => {
      (prisma.masterExecutionVault.findMany as jest.Mock).mockResolvedValue([
        { winRateBps: 6000, maxDrawdownBps: 200, rollingVolumeUsd: 1000000 },
      ]);
      (prisma.trade.findMany as jest.Mock).mockResolvedValue([
        { executedAt: new Date(Date.now() - 3600000), confirmedAt: new Date() }, // 1h hold
      ]);
      (prisma.copierVault.findMany as jest.Mock).mockResolvedValue([
        { balance: 1000000000 }, // 1 SOL
      ]);
      (prisma.copierVault.count as jest.Mock).mockResolvedValue(1);
      (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ vol: "1000000" }]);

      const result = await leaderboardService.getAlphaSignals();

      expect(result.totalActiveMasters).toBe(1);
      expect(result.totalActiveCopiers).toBe(1);
      expect(result.riskAdjustedRatio.value).toBeDefined();
      expect(result.avgTradeHoldHours.value).toBe(1);
    });
  });
});
