// zephyr-backend/src/services/LeaderboardService.ts
//
// Milestone 2 — Week 10: Leaderboard System
//
// Responsibilities:
//   • getLeaderboard()       — paginated, filtered, sorted trader rankings
//   • getSpotlight()         — Trader of the Week + highlight cards
//   • getAlphaSignals()      — protocol-wide metrics (AUM, Volume, Hold time)
//   • getTraderRoiChart()    — ROI data points for charting
//
// OPTIMIZATION NOTE:
//   We currently compute "live" AUM for the requested page of traders by querying
//   on-chain balances of all their copiers. This ensures real-time accuracy for
//   the leaderboard display.
//
//   Adding a 'dailyPnL' or 'dailyRoi' column to PerformanceSnapshot in a future
//   migration would improve sorting accuracy for short-term windows.

import { prisma } from "@zephyr/db";
import { logger, fetchPythPrice, solanaService } from "@zephyr/core";
import { cachingService, CACHE_KEYS, CACHE_TTL } from "./RedisCachingService";
import { masterVaultService } from "./MasterVaultService";
import { getVaultTotalSolBalance } from "./VaultBalanceHelper";
import { PublicKey } from "@solana/web3.js";

const log = logger.child({ module: "LeaderboardService" });

const SOL_USD_FEED_ID = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

// ── Types

export type Period = "7d" | "30d" | "90d" | "all";
export type SortField = "pnl" | "roi" | "winRate" | "maxDrawdown" | "aum" | "copiers" | "volume";

export interface TraderMetrics {
  volumeUsd: number;
  winRatePct: number;
  maxDrawdownPct: number;
  aumUsd: number;
  pnlUsd: number;
  roiPct: number;
  activeCopiers: number;
  totalTrades: number;
  daysActive: number;
  copierRetentionPct: number;
  profitFactor: number;
  sharpeRatio: number;
}

export interface LeaderboardEntry {
  rank: number;
  masterWallet: string;
  vaultPda: string;
  user: {
    walletAddress: string;
    username: string | null;
    displayName: string | null;
    avatar: string | null;
    isVerified: boolean;
    twitter?: string | null;
    telegram?: string | null;
    discord?: string | null;
    createdAt: string;
    updatedAt: string;
  };
  currentTier: number;
  tierLabel: string;
  tierShortLabel: string;
  metrics: TraderMetrics;
  compositeScore: number;
}

export interface AlphaSignals {
  riskAdjustedRatio: { value: number; label: string; status: string };
  avgTradeHoldHours: { value: number; label: string; status: string };
  totalCopierEquityUsd: { value: number; formatted: string; status: string };
  totalActiveMasters: number;
  totalActiveCopiers: number;
  protocolVolumeUsd30d: number;
  protocolVolumeUsdAllTime: number;
  protocolVolume24hChange: number;
}

// ── Constants
const TIER_LABELS: Record<number, string> = {
  1: "Community Trader",
  2: "Rising Trader",
  3: "Verified Alpha",
  4: "Elite Insto",
  5: "Institutional",
};

/** Short labels that match Figma filter pills */
const TIER_SHORT_LABELS: Record<number, string> = {
  1: "Community",
  2: "Rising",
  3: "Verified",
  4: "Elite",
  5: "Insto",
};

// ── Helpers

function periodToStartDate(period: Period): Date | null {
  if (period === "all") return null;
  const days = parseInt(period);
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

/** Robust BigInt -> Number conversion */
const toNum = (val: any) => (val ? Number(val) : 0);
/** Prisma decimal/float -> JS number */
const toFloat = (val: any) => (val ? parseFloat(val.toString()) : 0);

function formatCompact(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}K`;
  return `$${amount.toFixed(0)}`;
}

function currentWeekLabel(): string {
  const now = new Date();
  const start = new Date(now);
  start.setUTCDate(start.getUTCDate() - 7);
  const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${fmt(start)} – ${fmt(now)}`;
}

// ── Service class

class LeaderboardService {
  private cachedSolPrice: { microUsd: bigint; timestamp: number } | null = null;
  private readonly SOL_CACHE_TTL_MS = 30_000; // 30 seconds

  private async getCachedSolPrice(): Promise<bigint> {
    const now = Date.now();
    if (this.cachedSolPrice && now - this.cachedSolPrice.timestamp < this.SOL_CACHE_TTL_MS) {
      return this.cachedSolPrice.microUsd;
    }

    try {
      const solPrice = await fetchPythPrice(SOL_USD_FEED_ID);
      this.cachedSolPrice = { microUsd: solPrice.microUsd, timestamp: now };
      return solPrice.microUsd;
    } catch (err) {
      log.warn("Oracle fetch failed, using stale cache if available", { error: err });
      return this.cachedSolPrice?.microUsd ?? BigInt(150_000_000); // Fallback to $150
    }
  }

  // ── 1. Main leaderboard

  async getLeaderboard(params: {
    period: Period;
    tier?: number;
    sort: SortField;
    page: number;
    limit: number;
  }): Promise<{ traders: LeaderboardEntry[]; total: number; page: number; limit: number }> {
    const { period, tier, sort, page, limit } = params;
    const startDate = periodToStartDate(period);
    const skip = (page - 1) * limit;

    log.debug("Fetching leaderboard", { period, tier, sort, page, limit });

    // Build order by clause based on sort field
    const orderBy: any[] = [];
    switch (sort) {
      case "pnl":
        // Sort by PnL, then by AUM as tiebreaker
        orderBy.push({ totalRealizedProfit: "desc" });
        orderBy.push({ rollingAumUsd: "desc" });
        break;
      case "roi":
        orderBy.push({ rollingVolumeUsd: "desc" });
        break;
      case "winRate":
        orderBy.push({ winRateBps: "desc" });
        break;
      case "maxDrawdown":
        orderBy.push({ maxDrawdownBps: "asc" });
        break;
      case "aum":
        orderBy.push({ rollingAumUsd: "desc" });
        break;
      case "copiers":
        orderBy.push({ copierVaults: { _count: "desc" } });
        break;
      case "volume":
        orderBy.push({ rollingVolumeUsd: "desc" });
        break;
      default:
        // Default: PnL with AUM tiebreaker
        orderBy.push({ totalRealizedProfit: "desc" });
        orderBy.push({ rollingAumUsd: "desc" });
    }

    const [vaults, total] = await Promise.all([
      prisma.masterExecutionVault.findMany({
        where: {
          isPaused: false,
          ...(tier !== undefined ? { currentTier: tier } : {}),
        },
        include: {
          user: {
            select: {
              walletAddress: true,
              username: true,
              displayName: true,
              avatar: true,
              isVerified: true,
              twitter: true,
              telegram: true,
              discord: true,
              createdAt: true,
              updatedAt: true,
            },
          },
          _count: { select: { copierVaults: true } },
          ...(startDate
            ? {
                performanceSnapshots: {
                  where: { snapshotDate: { gte: startDate } },
                  orderBy: { snapshotDate: "desc" },
                  take: 30, // Only fetch last 30 days, not all
                  select: {
                    snapshotDate: true,
                    dailyVolumeUsd: true,
                    dailyTrades: true,
                    dailyWinningTrades: true,
                    maxDrawdownBps: true,
                    rolling30dAumUsd: true,
                    copierRetentionBps: true,
                    dailyFeesEarnedRaw: true,
                  },
                },
              }
            : {}),
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.masterExecutionVault.count({
        where: {
          isPaused: false,
          ...(tier !== undefined ? { currentTier: tier } : {}),
        },
      }),
    ]);

    // Get current SOL price (cached)
    const solPriceMicroUsd = await this.getCachedSolPrice();
    const solPriceUsd = Number(solPriceMicroUsd) / 1_000_000;

    // Fetch live AUM ONLY for the vaults on this page
    const vaultIds = vaults.map((v) => v.id);
    const copierVaultsByMasterId = await this.getLiveAumByVaultIds(vaultIds, solPriceUsd);

    // Fetch Profit Factors for this page
    const profitFactorsByVaultId = await this.calculateProfitFactors(vaultIds);

    // Fetch live trade stats for this period ONLY
    const tradeStatsRows = startDate
      ? await prisma.$queryRaw<
          { vaultId: string; total: bigint; winning: bigint; sells: bigint }[]
        >`
          SELECT 
            mev.id AS "vaultId", 
            COUNT(t.id)::bigint AS total,
            COUNT(t.id) FILTER (WHERE t.trade_type IN ('SELL', 'PARTIAL_SELL') AND t.realized_profit_raw > 0)::bigint AS winning,
            COUNT(t.id) FILTER (WHERE t.trade_type IN ('SELL', 'PARTIAL_SELL'))::bigint AS sells
          FROM master_execution_vaults mev
          LEFT JOIN trades t ON t.master_execution_vault_id = mev.id 
            AND t.status IN ('CONFIRMED', 'PENDING')
            AND t.vault_type = 'MASTER'
            AND t.executed_at >= ${startDate}
          WHERE mev.id IN (${vaultIds})
          GROUP BY mev.id
        `
      : await prisma.$queryRaw<
          { vaultId: string; total: bigint; winning: bigint; sells: bigint }[]
        >`
          SELECT 
            mev.id AS "vaultId", 
            COUNT(t.id)::bigint AS total,
            COUNT(t.id) FILTER (WHERE t.trade_type IN ('SELL', 'PARTIAL_SELL') AND t.realized_profit_raw > 0)::bigint AS winning,
            COUNT(t.id) FILTER (WHERE t.trade_type IN ('SELL', 'PARTIAL_SELL'))::bigint AS sells
          FROM master_execution_vaults mev
          LEFT JOIN trades t ON t.master_execution_vault_id = mev.id 
            AND t.status IN ('CONFIRMED', 'PENDING')
            AND t.vault_type = 'MASTER'
          WHERE mev.id IN (${vaultIds})
          GROUP BY mev.id
        `;

    const tradeStatsByVaultId = new Map<string, { total: number; winning: number; sells: number }>(
      tradeStatsRows.map((r) => [
        r.vaultId,
        { total: Number(r.total), winning: Number(r.winning), sells: Number(r.sells) },
      ]),
    );

    // Compute metrics for every vault
    const traders: LeaderboardEntry[] = vaults.map((vault, idx) => {
      const liveAumUsd = copierVaultsByMasterId.get(vault.id);
      const profitFactor = profitFactorsByVaultId.get(vault.id) || 1.0;
      const stats = tradeStatsByVaultId.get(vault.id);
      const metrics = this.computeMetrics(
        vault,
        period,
        startDate,
        liveAumUsd,
        profitFactor,
        stats?.total,
        stats?.winning,
        stats?.sells,
      );
      const compositeScore = this.computeCompositeScore(metrics);

      return {
        rank: skip + idx + 1,
        masterWallet: vault.masterWallet,
        vaultPda: vault.vaultPda,
        user: vault.user,
        currentTier: vault.currentTier,
        tierLabel: (vault.currentTier > 0 && TIER_SHORT_LABELS[vault.currentTier]) || "Community",
        tierShortLabel:
          (vault.currentTier > 0 && TIER_SHORT_LABELS[vault.currentTier]) || "Community",
        metrics,
        compositeScore,
      };
    });

    return { traders, total, page, limit };
  }

  /**
   * Search for traders (MasterExecutionVault owners) by display name or wallet address.
   */
  async searchTraders(query: string, limit: number = 10): Promise<any[]> {
    return prisma.masterExecutionVault.findMany({
      where: {
        user: {
          OR: [
            { displayName: { contains: query, mode: "insensitive" } },
            { walletAddress: { contains: query, mode: "insensitive" } },
          ],
        },
      },
      include: {
        user: {
          select: {
            walletAddress: true,
            username: true,
            displayName: true,
            avatar: true,
            isVerified: true,
          },
        },
      },
      take: limit,
    });
  }

  // ── 2. Spotlight section

  async getSpotlight(): Promise<{
    trader: LeaderboardEntry | null;
    week: string;
    highlights: any[];
  }> {
    const startDate = periodToStartDate("7d")!;

    // Fetch top 10 candidates by PnL first to minimize heavy live AUM fetching
    const vaults = await prisma.masterExecutionVault.findMany({
      where: { isPaused: false },
      include: {
        user: {
          select: {
            walletAddress: true,
            username: true,
            displayName: true,
            avatar: true,
            isVerified: true,
            twitter: true,
            telegram: true,
            discord: true,
          },
        },
        _count: { select: { copierVaults: true } },
        performanceSnapshots: {
          where: { snapshotDate: { gte: startDate } },
          orderBy: { snapshotDate: "desc" },
        },
      },
      orderBy: { totalRealizedProfit: "desc" },
      take: 10,
    });

    if (vaults.length === 0) {
      return { trader: null, week: currentWeekLabel(), highlights: [] };
    }

    // Get current SOL price (cached)
    const solPriceMicroUsd = await this.getCachedSolPrice();
    const solPriceUsd = Number(solPriceMicroUsd) / 1_000_000;

    // Fetch live trade stats for spotlight candidates
    const vaultIds = vaults.map((v) => v.id);
    const liveAumByVaultId = await this.getLiveAumByVaultIds(vaultIds, solPriceUsd);
    const profitFactorsByVaultId = await this.calculateProfitFactors(vaultIds);

    // Fetch live trade stats for spotlight period (7d)
    const tradeStatsRows = await prisma.$queryRaw<
      { vaultId: string; total: bigint; winning: bigint; sells: bigint }[]
    >`
      SELECT 
        mev.id AS "vaultId", 
        COUNT(t.id)::bigint AS total,
        COUNT(t.id) FILTER (WHERE t.trade_type IN ('SELL', 'PARTIAL_SELL') AND t.realized_profit_raw > 0)::bigint AS winning,
        COUNT(t.id) FILTER (WHERE t.trade_type IN ('SELL', 'PARTIAL_SELL'))::bigint AS sells
      FROM master_execution_vaults mev
      LEFT JOIN trades t ON t.master_execution_vault_id = mev.id 
        AND t.status IN ('CONFIRMED', 'PENDING')
        AND t.vault_type = 'MASTER'
        AND t.executed_at >= ${startDate}
      WHERE mev.id IN (${vaultIds})
      GROUP BY mev.id
    `;
    const tradeStatsByVaultId = new Map<string, { total: number; winning: number; sells: number }>(
      tradeStatsRows.map((r) => [
        r.vaultId,
        { total: Number(r.total), winning: Number(r.winning), sells: Number(r.sells) },
      ]),
    );

    // Rank vaults by 7-day composite score
    const scored = vaults
      .map((vault) => {
        const liveAumUsd = liveAumByVaultId.get(vault.id);
        const profitFactor = profitFactorsByVaultId.get(vault.id) || 1.0;
        const liveStats = tradeStatsByVaultId.get(vault.id);
        const metrics = this.computeMetrics(
          vault,
          "7d",
          startDate,
          liveAumUsd,
          profitFactor,
          liveStats?.total,
          liveStats?.winning,
          liveStats?.sells,
        );
        return { vault, metrics, score: this.computeCompositeScore(metrics) };
      })
      .sort((a, b) => b.score - a.score);

    const winner = scored[0];
    const { vault, metrics } = winner;

    return {
      week: currentWeekLabel(),
      trader: {
        rank: 1,
        masterWallet: vault.masterWallet,
        vaultPda: vault.vaultPda,
        user: vault.user,
        currentTier: vault.currentTier,
        tierLabel: TIER_LABELS[vault.currentTier] ?? "Community",
        tierShortLabel: TIER_SHORT_LABELS[vault.currentTier] ?? "Community",
        metrics,
        compositeScore: winner.score,
      },
      highlights: [
        {
          label: "PNL (7D)",
          value: `$${metrics.pnlUsd.toLocaleString()}`,
          subLabel: `${metrics.roiPct >= 0 ? "+" : ""}${metrics.roiPct.toFixed(1)}%`,
        },
        {
          label: "Win Rate",
          value: `${metrics.winRatePct.toFixed(1)}%`,
          subLabel: `PF: ${metrics.profitFactor.toFixed(2)}`,
        },
        {
          label: "Sharpe",
          value: metrics.sharpeRatio.toFixed(2),
          subLabel: "Risk-Adj Return",
        },
      ],
    };
  }

  // ── 3. Alpha Signals

  async getAlphaSignals(): Promise<AlphaSignals> {
    const startDate30d = periodToStartDate("30d")!;

    // Use aggregated values from DB for signal speed
    const activeVaults = await prisma.masterExecutionVault.findMany({
      where: { isPaused: false },
      select: {
        id: true,
        winRateBps: true,
        maxDrawdownBps: true,
        rollingVolumeUsd: true,
        rollingAumUsd: true,
      },
    });

    const activeCopiersCount = await prisma.copierVault.count({
      where: { isPaused: false },
    });

    // Volume last 30d (from analytics-aggregated rollingVolumeUsd)
    const protocolVolumeUsd30d = activeVaults.reduce(
      (acc, v) => acc + toFloat(v.rollingVolumeUsd),
      0,
    );

    // All-time protocol volume
    const allTimeVolumeRow = await prisma.$queryRaw<{ vol: string | null }[]>`
      SELECT SUM(volume_usd)::text AS vol
      FROM trades
      WHERE status IN ('CONFIRMED', 'PENDING')
      AND vault_type = 'MASTER'
    `;
    const protocolVolumeUsdAllTime = parseFloat(allTimeVolumeRow[0]?.vol ?? "0") || 0;

    // 24h Change Protocol Volume
    const now = new Date();
    const ago24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const ago48h = new Date(now.getTime() - 48 * 60 * 60 * 1000);

    const [vol24hRow, vol48hRow] = await Promise.all([
      prisma.$queryRaw<{ vol: string | null }[]>`
        SELECT SUM(volume_usd)::text AS vol
        FROM trades
        WHERE status IN ('CONFIRMED', 'PENDING')
        AND vault_type = 'MASTER'
        AND executed_at >= ${ago24h}
      `,
      prisma.$queryRaw<{ vol: string | null }[]>`
        SELECT SUM(volume_usd)::text AS vol
        FROM trades
        WHERE status IN ('CONFIRMED', 'PENDING')
        AND vault_type = 'MASTER'
        AND executed_at >= ${ago48h}
        AND executed_at < ${ago24h}
      `,
    ]);

    const vol24h = parseFloat(vol24hRow[0]?.vol ?? "0") || 0;
    const volPrev24h = parseFloat(vol48hRow[0]?.vol ?? "0") || 0;

    let protocolVolume24hChange = 0;
    if (volPrev24h > 0) {
      protocolVolume24hChange = ((vol24h - volPrev24h) / volPrev24h) * 100;
    } else if (vol24h > 0) {
      protocolVolume24hChange = 100;
    }

    const solPriceMicroUsd = await this.getCachedSolPrice();
    const solPriceUsd = Number(solPriceMicroUsd) / 1_000_000;

    // Fetch protocol-wide Sharpe Ratio for signal
    const protocolSharpe = await this.computeProtocolSharpe();

    // Fetch hold time from recent trades
    const recentTrades = await prisma.trade.findMany({
      where: { confirmedAt: { gte: startDate30d } },
      select: { executedAt: true, confirmedAt: true },
      take: 100,
    });

    let totalHours = 0;
    let count = 0;
    for (const t of recentTrades) {
      if (t.confirmedAt) {
        const diffMs = t.confirmedAt.getTime() - t.executedAt.getTime();
        totalHours += diffMs / (1000 * 60 * 60);
        count++;
      }
    }
    const avgHold = count > 0 ? Number((totalHours / count).toFixed(1)) : 0;

    // Total copier equity (Live AUM for all)
    const copierVaults = await prisma.copierVault.findMany({
      where: { isPaused: false },
      select: { balance: true },
    });
    const totalLamports = copierVaults.reduce((acc, cv) => acc + toNum(cv.balance), 0);
    const totalEquityUsd = (totalLamports / 1_000_000_000) * solPriceUsd;

    return {
      riskAdjustedRatio: {
        value: protocolSharpe,
        label: protocolSharpe > 2 ? "OPTIMAL" : "STABLE",
        status: protocolSharpe > 2 ? "OPTIMAL" : "STABLE",
      },
      avgTradeHoldHours: {
        value: avgHold,
        label: avgHold < 24 ? "STABLE" : "TRENDING",
        status: avgHold < 24 ? "STABLE" : "TRENDING",
      },
      totalCopierEquityUsd: {
        value: totalEquityUsd,
        formatted: formatCompact(totalEquityUsd),
        status: "GROWING",
      },
      totalActiveMasters: activeVaults.length,
      totalActiveCopiers: activeCopiersCount,
      protocolVolumeUsd30d,
      protocolVolumeUsdAllTime,
      protocolVolume24hChange: Number(protocolVolume24hChange.toFixed(2)),
    };
  }

  // ── 4. ROI Chart

  async getTraderRoiChart(identifier: string): Promise<{ intervals: any[] }> {
    const vault = await prisma.masterExecutionVault.findFirst({
      where: {
        OR: [{ masterWallet: identifier }, { vaultPda: identifier }],
      },
      select: { id: true, totalRealizedProfit: true, totalDeposits: true, rollingAumUsd: true },
    });

    if (!vault) return { intervals: [] };

    // Standard Figma checkpoints: last [3, 7, 14, 22, 30] days
    const days = [3, 7, 14, 22, 30];
    const now = new Date();

    const snapshots = await prisma.performanceSnapshot.findMany({
      where: { masterExecutionVaultId: vault.id },
      orderBy: { snapshotDate: "desc" },
      take: 31,
    });

    const intervals = days.map((day) => {
      const targetDate = new Date(now);
      targetDate.setUTCDate(targetDate.getUTCDate() - day);

      // Find closest snapshot to target date
      const snap =
        snapshots.find((s) => s.snapshotDate <= targetDate) || snapshots[snapshots.length - 1];

      if (!snap) return { day, roiPct: 0, volumeUsd: 0, winRatePct: 0, aumUsd: 0 };

      // Calculate ROI relative to initial deposit or starting high water mark
      const currentProfit = toFloat(snap.cumulativeRealizedProfitUsd);
      const roiPct =
        toFloat(vault.totalDeposits) > 0
          ? (currentProfit / (toFloat(vault.totalDeposits) / 1e9)) * 100
          : 0;

      return {
        day,
        roiPct: Number(roiPct.toFixed(2)),
        volumeUsd: toFloat(snap.dailyVolumeUsd),
        winRatePct: snap.winRateBps / 100,
        aumUsd: toFloat(snap.rolling30dAumUsd),
        cumulativeVolumeUsd: toFloat(snap.rolling30dVolumeUsd),
      };
    });

    return { intervals };
  }

  // ── 5. Single trader by vault address ──────────────────────────────────────

  async getTraderByVaultAddress(vaultPda: string): Promise<LeaderboardEntry | null> {
    const cleanId = vaultPda.trim();
    log.debug("Fetching trader profile", { identifier: cleanId });

    // 1. Attempt to find directly in MasterExecutionVault
    let vault = await prisma.masterExecutionVault.findFirst({
      where: {
        OR: [{ vaultPda: cleanId }, { masterWallet: cleanId }, { id: cleanId }],
      },
      include: {
        user: {
          select: {
            walletAddress: true,
            username: true,
            displayName: true,
            avatar: true,
            isVerified: true,
            twitter: true,
            telegram: true,
            discord: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        _count: { select: { copierVaults: true } },
        performanceSnapshots: {
          orderBy: { snapshotDate: "desc" },
          take: 100,
          select: {
            snapshotDate: true,
            dailyVolumeUsd: true,
            dailyTrades: true,
            dailyWinningTrades: true,
            maxDrawdownBps: true,
            rolling30dAumUsd: true,
            rolling30dVolumeUsd: true,
            copierRetentionBps: true,
            dailyFeesEarnedRaw: true,
            cumulativeRealizedProfitUsd: true,
          },
        },
      },
    });

    // 2. If not found, maybe it's a CopierVault PDA? Resolve to its Master.
    if (!vault) {
      log.debug("Identifier not found in MasterExecutionVault, checking CopierVault", {
        identifier: cleanId,
      });
      const copier = await prisma.copierVault.findUnique({
        where: { vaultPda: cleanId },
        select: { masterExecutionVaultId: true },
      });

      if (copier) {
        vault = await prisma.masterExecutionVault.findUnique({
          where: { id: copier.masterExecutionVaultId },
          include: {
            user: {
              select: {
                walletAddress: true,
                username: true,
                displayName: true,
                avatar: true,
                isVerified: true,
                createdAt: true,
                updatedAt: true,
              },
            },
            _count: { select: { copierVaults: true } },
            performanceSnapshots: {
              orderBy: { snapshotDate: "desc" },
              take: 100,
              select: {
                snapshotDate: true,
                dailyVolumeUsd: true,
                dailyTrades: true,
                dailyWinningTrades: true,
                maxDrawdownBps: true,
                rolling30dAumUsd: true,
                rolling30dVolumeUsd: true,
                copierRetentionBps: true,
                dailyFeesEarnedRaw: true,
                cumulativeRealizedProfitUsd: true,
              },
            },
          },
        });
      }
    }

    if (!vault) {
      log.warn("Trader not found for identifier", { identifier: cleanId });
      return null;
    }

    // Get current SOL price (cached)
    const solPriceMicroUsd = await this.getCachedSolPrice();
    const solPriceUsd = Number(solPriceMicroUsd) / 1_000_000;

    // Fetch TRULY LIVE AUM for single trader profile (consistent with owner view)
    const liveAumUsd = await masterVaultService.getLiveAum(vault.vaultPda, solPriceUsd);
    const profitFactors = await this.calculateProfitFactors([vault.id]);

    const metrics = this.computeMetrics(
      vault,
      "all",
      null,
      liveAumUsd,
      profitFactors.get(vault.id) || 1.0,
    );
    const compositeScore = this.computeCompositeScore(metrics);

    return {
      rank: 0,
      masterWallet: vault.masterWallet,
      vaultPda: vault.vaultPda,
      user: {
        ...vault.user,
        createdAt: vault.user.createdAt.toISOString(),
        updatedAt: vault.user.updatedAt.toISOString(),
      },
      currentTier: vault.currentTier,
      tierLabel: (vault.currentTier > 0 && TIER_LABELS[vault.currentTier]) || "Community",
      tierShortLabel:
        (vault.currentTier > 0 && TIER_SHORT_LABELS[vault.currentTier]) || "Community",
      metrics,
      compositeScore,
    };
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  /**
   * Metrics calculation:
   * All-time → pull directly from MasterExecutionVault columns.
   * Period    → aggregate from PerformanceSnapshot rows for that window.
   */
  private computeMetrics(
    vault: any,
    period: Period,
    startDate: Date | null,
    liveAumUsd?: number,
    profitFactor: number = 1.0,
    liveTradeCount?: number,
    liveWinningCount?: number,
    liveSellCount?: number,
  ): TraderMetrics {
    const snaps = vault.performanceSnapshots || [];
    const sharpeRatio = this.computeSharpeRatio(snaps);

    if (period === "all" || !startDate) {
      // Use live AUM if available, fallback to cached
      const cachedAumUsd = toFloat(vault.rollingAumUsd);
      const displayAumUsd = liveAumUsd !== undefined && liveAumUsd > 0 ? liveAumUsd : cachedAumUsd;
      return {
        volumeUsd: toNum(vault.totalVolume) / 1_000_000,
        winRatePct: vault.winRateBps / 100,
        maxDrawdownPct: vault.maxDrawdownBps / 100,
        aumUsd: displayAumUsd,
        pnlUsd: toNum(vault.totalRealizedProfit) / 1_000_000,
        roiPct:
          vault.totalDeposits > 0
            ? (toNum(vault.totalRealizedProfit) /
                1_000_000 /
                (toFloat(vault.totalDeposits) / 1e9)) *
              100
            : 0,
        activeCopiers: vault._count?.copierVaults || 0,
        totalTrades: liveTradeCount !== undefined ? liveTradeCount : vault.totalTrades || 0,
        daysActive: vault.daysActive || 0,
        copierRetentionPct: (vault.copierRetentionBps || 0) / 100,
        profitFactor,
        sharpeRatio,
      };
    }

    // Aggregates for the window
    const volumeUsd = snaps.reduce((acc: number, s: any) => acc + toFloat(s.dailyVolumeUsd), 0);
    const trades =
      liveTradeCount !== undefined
        ? liveTradeCount
        : snaps.reduce((acc: number, s: any) => acc + (s.dailyTrades || 0), 0);
    const wins =
      liveWinningCount !== undefined
        ? liveWinningCount
        : snaps.reduce((acc: number, s: any) => acc + (s.dailyWinningTrades || 0), 0);

    // For win rate: if we have liveSellCount, use it. Else we use total trades from snaps as fallback denominator.
    const denominator = liveSellCount !== undefined ? liveSellCount : trades;
    const winRatePct = denominator > 0 ? (wins / denominator) * 100 : (vault.winRateBps || 0) / 100;

    const maxDrawdownPct =
      snaps.length > 0
        ? Math.max(...snaps.map((s: any) => s.maxDrawdownBps ?? 0)) / 100
        : (vault.maxDrawdownBps ?? 0) / 100;

    // AUM: use live if available, fallback to snapshot/cached
    const latestSnap = snaps[0]; // ordered desc
    const cachedAumUsd = latestSnap
      ? toFloat(latestSnap.rolling30dAumUsd)
      : toFloat(vault.rollingAumUsd);
    const aumUsd = liveAumUsd !== undefined && liveAumUsd > 0 ? liveAumUsd : cachedAumUsd;

    const copierRetentionBps = latestSnap?.copierRetentionBps ?? vault.copierRetentionBps ?? 0;

    const pnlUsd = toNum(vault.totalRealizedProfit) / 1_000_000;
    const roiPct =
      vault.totalDeposits > 0
        ? (toNum(vault.totalRealizedProfit) / 1_000_000 / (toFloat(vault.totalDeposits) / 1e9)) *
          100
        : 0;

    return {
      volumeUsd,
      winRatePct,
      maxDrawdownPct,
      aumUsd,
      pnlUsd,
      roiPct,
      activeCopiers: vault._count?.copierVaults || 0,
      totalTrades: trades,
      daysActive: vault.daysActive || 0,
      copierRetentionPct: copierRetentionBps / 100,
      profitFactor,
      sharpeRatio,
    };
  }

  /**
   * Composite score (0-100) weighting based on Industrial DeFi standards:
   *   40% — Profitability (ROI + Profit Factor + Absolute PnL)
   *   30% — Risk Control (Sharpe Ratio + Max Drawdown inverse)
   *   20% — Consistency (Win Rate * Volume Confidence)
   *   10% — Popularity (AUM & Copiers)
   */
  private computeCompositeScore(m: TraderMetrics): number {
    // 1. Profitability (40%)
    const roiScore = Math.min(100, (Math.max(0, m.roiPct) / 150) * 100) * 0.15;
    const pfScore = Math.min(100, (Math.max(0, m.profitFactor - 1) / 2) * 100) * 0.15;
    const pnlScore = Math.min(100, (Math.max(0, m.pnlUsd) / 250_000) * 100) * 0.1;

    // 2. Risk (30%)
    const sharpeScore = Math.min(100, (Math.max(0, m.sharpeRatio) / 4) * 100) * 0.15;
    const mddScore = Math.max(0, 100 - m.maxDrawdownPct * 2.5) * 0.15;

    // 3. Consistency (20%)
    const confidenceFactor = Math.min(1, Math.log1p(m.volumeUsd) / Math.log1p(100_000));
    const winScore = m.winRatePct * confidenceFactor * 0.2;

    // 4. Popularity (10%)
    const aumScore = Math.min(100, Math.log1p(m.aumUsd / 2000) * 12) * 0.05;
    const copierScore = Math.min(100, Math.log1p(m.activeCopiers) * 20) * 0.05;

    let baseScore =
      roiScore + pfScore + pnlScore + sharpeScore + mddScore + winScore + aumScore + copierScore;

    // 5. Severe Risk Multiplier
    if (m.maxDrawdownPct > 25) {
      const penaltyMultiplier = Math.max(0, 1 - (m.maxDrawdownPct - 25) / 35);
      baseScore *= penaltyMultiplier;
    }

    return Math.max(0, Math.min(100, baseScore));
  }

  /**
   * Calculate Sharpe Ratio from daily returns.
   * Daily Return = (cumulativePnL[t] - cumulativePnL[t-1]) / AUM[t-1]
   */
  private computeSharpeRatio(snapshots: any[]): number {
    if (snapshots.length < 5) return 0;

    const returns: number[] = [];
    for (let i = 0; i < snapshots.length - 1; i++) {
      const current = toFloat(snapshots[i].cumulativeRealizedProfitUsd);
      const previous = toFloat(snapshots[i + 1].cumulativeRealizedProfitUsd);
      const aum = toFloat(snapshots[i + 1].rolling30dAumUsd) || 100; // avoid div by zero

      const dailyReturn = (current - previous) / aum;
      returns.push(dailyReturn);
    }

    if (returns.length === 0) return 0;

    const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const stdDev = Math.sqrt(
      returns.map((x) => Math.pow(x - avgReturn, 2)).reduce((a, b) => a + b) / returns.length,
    );

    if (stdDev === 0) return 0;

    // Annualize Sharpe (assuming 365 trading days in crypto)
    return (avgReturn / stdDev) * Math.sqrt(365);
  }

  /**
   * Calculate Profit Factor: Gross Profit / Gross Loss
   */
  private async calculateProfitFactors(vaultIds: string[]): Promise<Map<string, number>> {
    if (vaultIds.length === 0) return new Map();

    const results = await prisma.$queryRaw<any[]>`
      SELECT 
        master_execution_vault_id as id,
        SUM(CASE WHEN amount_out_decimal > amount_in_decimal THEN amount_out_decimal - amount_in_decimal ELSE 0 END)::text as profit,
        SUM(CASE WHEN amount_out_decimal < amount_in_decimal THEN amount_in_decimal - amount_out_decimal ELSE 0 END)::text as loss
      FROM trades
      WHERE master_execution_vault_id IN (${vaultIds})
      AND status = 'CONFIRMED'
      AND vault_type = 'MASTER'
      GROUP BY master_execution_vault_id
    `;

    const factorMap = new Map<string, number>();
    for (const r of results) {
      const profit = parseFloat(r.profit || "0");
      const loss = Math.abs(parseFloat(r.loss || "0"));
      factorMap.set(r.id, loss > 0 ? profit / loss : profit > 0 ? 5.0 : 1.0);
    }
    return factorMap;
  }

  private async computeProtocolSharpe(): Promise<number> {
    const snapshots = await prisma.performanceSnapshot.findMany({
      orderBy: { snapshotDate: "desc" },
      take: 100,
    });

    // Group snapshots by date to get daily protocol-wide PnL and AUM
    const dailyData = new Map<string, { pnl: number; aum: number }>();
    for (const s of snapshots) {
      const date = s.snapshotDate.toISOString().split("T")[0];
      const current = dailyData.get(date) || { pnl: 0, aum: 0 };
      dailyData.set(date, {
        pnl: current.pnl + toFloat(s.cumulativeRealizedProfitUsd),
        aum: current.aum + toFloat(s.rolling30dAumUsd),
      });
    }

    const sortedDates = Array.from(dailyData.keys()).sort().reverse();
    const returns: number[] = [];
    for (let i = 0; i < sortedDates.length - 1; i++) {
      const today = dailyData.get(sortedDates[i])!;
      const yesterday = dailyData.get(sortedDates[i + 1])!;
      if (yesterday.aum > 0) {
        returns.push((today.pnl - yesterday.pnl) / yesterday.aum);
      }
    }

    if (returns.length < 2) return 0;
    const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
    const stdDev = Math.sqrt(
      returns.map((x) => Math.pow(x - avgReturn, 2)).reduce((a, b) => a + b) / returns.length,
    );

    return stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(365) : 0;
  }

  /**
   * Fetch live AUM directly from database copier vault balances with Redis caching.
   * Removing synchronous RPC calls significantly improves leaderboard load times.
   * Returns a map of masterExecutionVaultId -> total AUM in USD.
   */
  private async getLiveAumByVaultIds(
    vaultIds: string[],
    solPriceUsd: number,
  ): Promise<Map<string, number>> {
    if (vaultIds.length === 0) return new Map();

    const aumByVault = new Map<string, number>();
    const cacheKeys = vaultIds.map((id) => CACHE_KEYS.MASTER_AUM(id));

    try {
      // 1. Try to get from Cache
      const cachedValues = await cachingService.multiGet<number>(cacheKeys);
      const missingVaultIds: string[] = [];

      for (let i = 0; i < vaultIds.length; i++) {
        const cached = cachedValues[i];
        if (cached !== null) {
          aumByVault.set(vaultIds[i], cached);
        } else {
          missingVaultIds.push(vaultIds[i]);
        }
      }

      if (missingVaultIds.length === 0) {
        return aumByVault;
      }

      // 2. Fetch vault PDAs from DB, then get LIVE on-chain balances via RPC
      //    This matches the frontend's getVaultTotalSolBalance() which includes
      //    native SOL + wSOL ATA — the only way to get accurate AUM.
      const [copierVaults, masterVaults] = await Promise.all([
        prisma.copierVault.findMany({
          where: { masterExecutionVaultId: { in: missingVaultIds } },
          select: { masterExecutionVaultId: true, vaultPda: true },
        }),
        prisma.masterExecutionVault.findMany({
          where: { id: { in: missingVaultIds } },
          select: { id: true, vaultPda: true },
        }),
      ]);

      const connection = solanaService.getConnection();

      // Fetch live SOL balance for each vault via RPC (in parallel, with error handling)
      const balancePromises: Promise<{ id: string; sol: number }>[] = [];

      for (const mv of masterVaults) {
        balancePromises.push(
          getVaultTotalSolBalance(connection, new PublicKey(mv.vaultPda))
            .then((sol) => ({ id: mv.id, sol }))
            .catch(() => ({ id: mv.id, sol: 0 })),
        );
      }

      for (const cv of copierVaults) {
        balancePromises.push(
          getVaultTotalSolBalance(connection, new PublicKey(cv.vaultPda))
            .then((sol) => ({ id: cv.masterExecutionVaultId, sol }))
            .catch(() => ({ id: cv.masterExecutionVaultId, sol: 0 })),
        );
      }

      const balances = await Promise.all(balancePromises);

      // Aggregate: sum SOL per master vault, then convert to USD
      const solByMasterId = new Map<string, number>();
      for (const id of missingVaultIds) solByMasterId.set(id, 0);

      for (const b of balances) {
        const current = solByMasterId.get(b.id) || 0;
        solByMasterId.set(b.id, current + b.sol);
      }

      const dbResults = new Map<string, number>();
      for (const [id, totalSol] of solByMasterId) {
        dbResults.set(id, totalSol * solPriceUsd);
      }

      // 3. Cache the new results
      const cacheEntries = missingVaultIds.map((id) => ({
        key: CACHE_KEYS.MASTER_AUM(id),
        data: dbResults.get(id) || 0,
        ttl: CACHE_TTL.MASTER_AUM,
      }));
      await cachingService.multiSet(cacheEntries);

      // Merge results
      for (const [id, val] of dbResults) {
        aumByVault.set(id, val);
      }

      return aumByVault;
    } catch (err) {
      log.warn("Failed to fetch live AUM, falling back to cached rolling AUM", {
        error: err,
      });
      return new Map();
    }
  }
}

export const leaderboardService = new LeaderboardService();
