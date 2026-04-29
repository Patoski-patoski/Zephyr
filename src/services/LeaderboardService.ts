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
import { PublicKey } from "@solana/web3.js";
import { logger, fetchPythPrice, solanaService } from "@zephyr/core";
import { cachingService, CACHE_KEYS, CACHE_TTL } from "./RedisCachingService";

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
  copierRetentionPct: number;
}

export interface LeaderboardEntry {
  rank: number;
  masterWallet: string;
  vaultPda: string;
  user: {
    walletAddress: string;
    displayName: string | null;
    avatar: string | null;
    isVerified: boolean;
    createdAt?: string;
    updatedAt?: string;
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
    const orderBy: any = {};
    switch (sort) {
      case "pnl": orderBy.totalRealizedProfit = "desc"; break;
      case "roi": orderBy.rollingVolumeUsd = "desc"; break; 
      case "winRate": orderBy.winRateBps = "desc"; break;
      case "maxDrawdown": orderBy.maxDrawdownBps = "asc"; break;
      case "aum": orderBy.rollingAumUsd = "desc"; break;
      case "copiers": orderBy.copierVaults = { _count: "desc" }; break;
      case "volume": orderBy.rollingVolumeUsd = "desc"; break;
      default: orderBy.totalRealizedProfit = "desc";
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

    // Compute metrics for every vault
    const traders: LeaderboardEntry[] = vaults.map((vault, idx) => {
      const liveAumUsd = copierVaultsByMasterId.get(vault.id);
      const metrics = this.computeMetrics(vault, period, startDate, liveAumUsd);
      const compositeScore = this.computeCompositeScore(metrics);

      return {
        rank: skip + idx + 1,
        masterWallet: vault.masterWallet,
        vaultPda: vault.vaultPda,
        user: vault.user,
        currentTier: vault.currentTier,
        tierLabel: (vault.currentTier > 0 && TIER_SHORT_LABELS[vault.currentTier]) || "Community",
        tierShortLabel: (vault.currentTier > 0 && TIER_SHORT_LABELS[vault.currentTier]) || "Community",
        metrics,
        compositeScore,
      };
    });

    return { traders, total, page, limit };
  }

  // ── 2. Spotlight section

  async getSpotlight(): Promise<{ trader: LeaderboardEntry | null; week: string; highlights: any[] }> {
    const startDate = periodToStartDate("7d")!;

    // Fetch top 10 candidates by PnL first to minimize heavy live AUM fetching
    const vaults = await prisma.masterExecutionVault.findMany({
      where: { isPaused: false },
      include: {
        user: {
          select: {
            walletAddress: true,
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

    // Fetch live AUM for spotlight candidates
    const vaultIds = vaults.map((v) => v.id);
    const liveAumByVaultId = await this.getLiveAumByVaultIds(vaultIds, solPriceUsd);

    // Rank vaults by 7-day composite score
    const scored = vaults
      .map((vault) => {
        const liveAumUsd = liveAumByVaultId.get(vault.id);
        const metrics = this.computeMetrics(vault, "7d", startDate, liveAumUsd);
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
          subLabel: "Last 7 days",
        },
        {
          label: "Max DD",
          value: `${metrics.maxDrawdownPct.toFixed(1)}%`,
          subLabel: "Risk Control",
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

    // Volume last 30d
    const protocolVolumeUsd30d = activeVaults.reduce((acc, v) => acc + toFloat(v.rollingVolumeUsd), 0);

    // Simple risk-adjusted ratio: avg(winRate) / avg(maxDrawdown)
    let totalWinRate = 0;
    let totalDD = 0;
    for (const v of activeVaults) {
      totalWinRate += v.winRateBps / 100;
      totalDD += Math.max(1, v.maxDrawdownBps / 100);
    }
    const avgWinRate = totalWinRate / (activeVaults.length || 1);
    const avgDD = totalDD / (activeVaults.length || 1);
    const riskRatio = Number((avgWinRate / avgDD).toFixed(1));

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

    // Get current SOL price (cached)
    const solPriceMicroUsd = await this.getCachedSolPrice();
    const solPriceUsd = Number(solPriceMicroUsd) / 1_000_000;

    // Total copier equity (Live AUM for all)
    const copierVaults = await prisma.copierVault.findMany({
      where: { isPaused: false },
      select: { balance: true },
    });
    const totalLamports = copierVaults.reduce((acc, cv) => acc + toNum(cv.balance), 0);
    const totalEquityUsd = (totalLamports / 1_000_000_000) * solPriceUsd;

    return {
      riskAdjustedRatio: {
        value: riskRatio,
        label: riskRatio > 3 ? "OPTIMAL" : "STABLE",
        status: riskRatio > 3 ? "OPTIMAL" : "STABLE",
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
    };
  }

  // ── 4. ROI Chart

  async getTraderRoiChart(identifier: string): Promise<{ intervals: any[] }> {
    const vault = await prisma.masterExecutionVault.findFirst({
      where: {
        OR: [
          { masterWallet: identifier },
          { vaultPda: identifier }
        ]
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
      const snap = snapshots.find((s) => s.snapshotDate <= targetDate) || snapshots[snapshots.length - 1];

      if (!snap) return { day, roiPct: 0, volumeUsd: 0, winRatePct: 0, aumUsd: 0 };

      return {
        day,
        roiPct: Number(((toFloat(snap.dailyVolumeUsd) / 10000) * (snap.winRateBps / 10000)).toFixed(2)), // placeholder logic
        volumeUsd: toFloat(snap.dailyVolumeUsd),
        winRatePct: snap.winRateBps / 100,
        aumUsd: toFloat(snap.rolling30dAumUsd),
        cumulativeVolumeUsd: toFloat(snap.dailyVolumeUsd) * day,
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
        OR: [
          { vaultPda: cleanId },
          { masterWallet: cleanId },
          { id: cleanId }
        ]
      },
      include: {
          user: {
            select: {
              walletAddress: true,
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
            copierRetentionBps: true,
            dailyFeesEarnedRaw: true,
          },
        },
      },
    });

    // 2. If not found, maybe it's a CopierVault PDA? Resolve to its Master.
    if (!vault) {
      log.debug("Identifier not found in MasterExecutionVault, checking CopierVault", { identifier: cleanId });
      const copier = await prisma.copierVault.findUnique({
        where: { vaultPda: cleanId },
        select: { masterExecutionVaultId: true }
      });

      if (copier) {
        vault = await prisma.masterExecutionVault.findUnique({
          where: { id: copier.masterExecutionVaultId },
          include: {
            user: {
              select: {
                walletAddress: true,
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
                copierRetentionBps: true,
                dailyFeesEarnedRaw: true,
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

    // Fetch live AUM for single trader
    const liveAumByVaultId = await this.getLiveAumByVaultIds([vault.id], solPriceUsd);
    const liveAumUsd = liveAumByVaultId.get(vault.id);

    const metrics = this.computeMetrics(vault, "all", null, liveAumUsd);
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
      tierShortLabel: (vault.currentTier > 0 && TIER_SHORT_LABELS[vault.currentTier]) || "Community",
      metrics,
      compositeScore,
    };
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  /**
   * Metrics calculation:
   * All-time → pull directly from MasterExecutionVault columns.
   * Period    → aggregate from PerformanceSnapshot rows for that window.
   *             PnL is the all-time value because the schema has no per-snapshot PnL column yet.
   */
  private computeMetrics(vault: any, period: Period, startDate: Date | null, liveAumUsd?: number): TraderMetrics {
    if (period === "all" || !startDate) {
      // Use live AUM if available, fallback to cached
      const cachedAumUsd = toFloat(vault.rollingAumUsd);
      const displayAumUsd = liveAumUsd !== undefined && liveAumUsd > 0 ? liveAumUsd : cachedAumUsd;
      return {
        volumeUsd: toNum(vault.totalVolume) / 1_000_000,
        winRatePct: vault.winRateBps / 100,
        maxDrawdownPct: vault.maxDrawdownBps / 100,
        aumUsd: displayAumUsd,
        // totalRealizedProfit is stored in micro-USD on-chain
        pnlUsd: toNum(vault.totalRealizedProfit) / 1_000_000,
        roiPct:
          vault.totalDeposits > 0
            ? (toNum(vault.totalRealizedProfit) / 1_000_000 / toFloat(vault.totalDeposits)) * 100
            : 0,
        activeCopiers: vault._count?.copierVaults || 0,
        copierRetentionPct: (vault.copierRetentionBps || 0) / 100,
      };
    }

    const snaps = vault.performanceSnapshots || [];

    // Aggregates for the window
    const volumeUsd = snaps.reduce((acc: number, s: any) => acc + toFloat(s.dailyVolumeUsd), 0);
    const trades = snaps.reduce((acc: number, s: any) => acc + (s.dailyTrades || 0), 0);
    const wins = snaps.reduce((acc: number, s: any) => acc + (s.dailyWinningTrades || 0), 0);
    const winRatePct = trades > 0 ? (wins / trades) * 100 : (vault.winRateBps || 0) / 100;

    const maxDrawdownPct =
      snaps.length > 0
        ? Math.max(...snaps.map((s: any) => s.maxDrawdownBps ?? 0)) / 100
        : (vault.maxDrawdownBps ?? 0) / 100;

    // AUM: use live if available, fallback to snapshot/cached
    const latestSnap = snaps[0]; // ordered desc
    const cachedAumUsd = latestSnap ? toFloat(latestSnap.rolling30dAumUsd) : toFloat(vault.rollingAumUsd);
    const aumUsd = liveAumUsd !== undefined && liveAumUsd > 0 ? liveAumUsd : cachedAumUsd;

    const copierRetentionBps = latestSnap?.copierRetentionBps ?? vault.copierRetentionBps ?? 0;

    const pnlUsd = toNum(vault.totalRealizedProfit) / 1_000_000;
    const roiPct =
      vault.totalDeposits > 0
        ? (toNum(vault.totalRealizedProfit) / 1_000_000 / toFloat(vault.totalDeposits)) * 100
        : 0;

    return {
      volumeUsd,
      winRatePct,
      maxDrawdownPct,
      aumUsd,
      pnlUsd,
      roiPct,
      activeCopiers: vault._count?.copierVaults || 0,
      copierRetentionPct: copierRetentionBps / 100,
    };
  }

  /**
   * Composite score (0-100) weighting:
   *   25% — PnL (profitability in USD)
   *   20% — ROI (return on investment)
   *   20% — Win Rate (trading skill)
   *   15% — Volume (platform activity)
   *   10% — Copiers (social proof)
   *   10% — Consistency (drawdown penalty)
   */
  private computeCompositeScore(m: TraderMetrics): number {
    const maxPnL = 1_000_000;
    const pnlScore = Math.min(100, (Math.max(0, m.pnlUsd) / maxPnL) * 100) * 0.25;

    const maxRoi = 100;
    const roiScore = Math.min(100, Math.max(0, m.roiPct + 50) / maxRoi * 100) * 0.2;

    const winScore = (m.winRatePct / 100) * 100 * 0.2;

    const volumeScore = Math.min(100, Math.log1p(m.volumeUsd / 1_000) * 20) * 0.15;

    const copierScore = Math.min(100, Math.log1p(m.activeCopiers) * 30) * 0.1;

    const drawdownPenalty = Math.min(10, (m.maxDrawdownPct / 100) * 100) * 0.1;

    return Math.max(0, Math.min(100, pnlScore + roiScore + winScore + volumeScore + copierScore - drawdownPenalty));
  }

  /**
   * Fetch live AUM directly from copier vault balances.
   * First tries DB balances, falls back to on-chain if needed.
   * Returns a map of masterExecutionVaultId -> total AUM in USD.
   */
  private async getLiveAumByVaultIds(vaultIds: string[], solPriceUsd: number): Promise<Map<string, number>> {
    if (vaultIds.length === 0) return new Map();

    try {
      // 1. Fetch both Master and Copier vaults for these IDs
      const [masterVaults, copierVaults] = await Promise.all([
        prisma.masterExecutionVault.findMany({
          where: { id: { in: vaultIds } },
          select: { id: true, vaultPda: true },
        }),
        prisma.copierVault.findMany({
          where: {
            masterExecutionVaultId: { in: vaultIds },
            isPaused: false,
          },
          select: {
            masterExecutionVaultId: true,
            vaultPda: true,
            balance: true,
          },
        }),
      ]);

      const aumByVault = new Map<string, number>();
      if (masterVaults.length === 0) return aumByVault;

      // Initialize map with master vault entries
      for (const mv of masterVaults) {
        aumByVault.set(mv.id, 0);
      }

      // 2. Collect all PDAs to query on-chain
      const connection = solanaService.getConnection();
      const masterPdas = masterVaults.map(mv => new PublicKey(mv.vaultPda));
      const copierPdas = copierVaults.map(cv => new PublicKey(cv.vaultPda));
      const allPdas = [...masterPdas, ...copierPdas];

      if (allPdas.length === 0) return aumByVault;

      // Batch query account info
      const accountsInfo = await connection.getMultipleAccountsInfo(allPdas, "confirmed");

      // 3. Process Master balances (SOL balance)
      masterVaults.forEach((mv, idx) => {
        const info = accountsInfo[idx];
        if (info) {
          const sol = Number(info.lamports) / 1_000_000_000;
          const current = aumByVault.get(mv.id) || 0;
          aumByVault.set(mv.id, current + sol * solPriceUsd);
        }
      });

      // 4. Process Copier balances (stored in account data at offset 72)
      const copierStartIndex = masterVaults.length;
      copierVaults.forEach((cv, idx) => {
        const info = accountsInfo[copierStartIndex + idx];
        let balanceLamports = BigInt(cv.balance);

        if (info && info.data && info.data.length >= 80) {
          try {
            balanceLamports = info.data.readBigUInt64LE(72);
          } catch (e) {
            log.warn("Failed to decode copier balance, falling back to DB", { vaultPda: cv.vaultPda });
          }
        }

        const sol = Number(balanceLamports) / 1_000_000_000;
        const current = aumByVault.get(cv.masterExecutionVaultId) || 0;
        aumByVault.set(cv.masterExecutionVaultId, current + sol * solPriceUsd);
      });

      return aumByVault;
    } catch (err) {
      log.warn("Failed to fetch live AUM, falling back to cached", { error: err });
      return new Map();
    }
  }
}

export const leaderboardService = new LeaderboardService();
