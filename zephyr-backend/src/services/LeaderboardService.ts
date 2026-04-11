// zephyr-backend/src/services/LeaderboardService.ts
//
// Milestone 2 — Week 10: Leaderboard System
//
// Responsibilities:
//   • getLeaderboard()       — paginated, filtered, sorted trader rankings
//   • getSpotlight()         — Trader of the Week with key highlights
//   • getTraderRoiChart()    — cumulative ROI at [3, 7, 14, 22, 30] day intervals
//   • getAlphaSignals()      — protocol-wide risk-adjusted signals grid
//
// Schema note:
//   PerformanceSnapshot has no "period-start PnL" column, so period-specific PnL
//   is approximated via volume × win-rate premium. Adding a `realizedProfitUsd`
//   column to PerformanceSnapshot in a future migration would improve accuracy.

import { prisma } from "@zephyr/db";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "LeaderboardService" });

// ── Types

export type Period = "7d" | "30d" | "90d" | "all";

export type SortField = "pnl" | "roi" | "winRate" | "maxDrawdown" | "aum" | "copiers" | "volume";

export interface TraderMetrics {
  volumeUsd: number;
  winRatePct: number;
  maxDrawdownPct: number;
  aumUsd: number;
  /** All-time realized profit in USD (or period proxy — see module comment) */
  pnlUsd: number;
  roiPct: number;
  activeCopiers: number;
  totalTrades: number;
  copierRetentionPct: number;
  daysActive: number;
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
  };
  currentTier: number;
    tierLabel: string; // Short label for display
  tierShortLabel: string;
  metrics: TraderMetrics;
  /** Internal composite score (0–100). Useful for "score bar" in the UI. */
  compositeScore: number;
}

export interface SpotlightResult {
  trader: LeaderboardEntry | null;
  week: string;
  highlights: Array<{ label: string; value: string; subLabel?: string }>;
}

export interface RoiInterval {
  day: number;
  roiPct: number;
  volumeUsd: number;
  winRatePct: number;
  aumUsd: number;
  cumulativeVolumeUsd: number;
}

export interface AlphaSignals {
  riskAdjustedRatio: {
    value: number;
    label: string;
    status: "OPTIMAL" | "STABLE" | "WARNING";
  };
  avgTradeHoldHours: {
    value: number;
    label: string;
    status: "OPTIMAL" | "STABLE" | "WARNING";
  };
  totalCopierEquityUsd: {
    value: number;
    formatted: string;
    status: "GROWING" | "STABLE" | "DECLINING";
  };
  totalActiveMasters: number;
  totalActiveCopiers: number;
  protocolVolumeUsd30d: number;
  protocolVolumeUsdAllTime: number;
}

// ── Constants
const TIER_LABELS: Record<number, string> = {
  0: "Unranked",
  1: "Community Trader",
  2: "Rising Trader",
  3: "Verified Alpha",
  4: "Elite Alpha",
  5: "Institutional Alpha",
};

/** Short labels that match Figma filter pills */
const TIER_SHORT_LABELS: Record<number, string> = {
  0: "Unranked",
  1: "Community",
  2: "Rising",
  3: "Verified",
  4: "Elite",
  5: "Institutional",
};

/** ROI chart checkpoints (days from today, looking back 30 days) */
const ROI_CHECKPOINTS = [3, 7, 14, 22, 30] as const;

// ── Helpers

/** Safely convert Decimal, BigInt, string, or number → float */
function toFloat(val: unknown): number {
  if (val === null || val === undefined) return 0;
  const n = parseFloat(val.toString());
  return isNaN(n) ? 0 : n;
}

/** Safely convert BigInt or number → number (precision loss OK for display) */
function toNum(val: unknown): number {
  if (val === null || val === undefined) return 0;
  return Number(val) || 0;
}

function periodToStartDate(period: Period): Date | null {
  if (period === "all") return null;
  const daysMap: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90 };
  const days = daysMap[period] ?? 30;
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function formatUsd(amount: number): string {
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
    const offset = (page - 1) * limit;

    log.debug("Fetching leaderboard", { period, tier, sort, page, limit });

    const vaults = await prisma.masterExecutionVault.findMany({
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
          },
        },
        _count: { select: { copierVaults: true } },
        // Only include snapshot join when we need period-specific data
        ...(startDate
          ? {
              performanceSnapshots: {
                where: { snapshotDate: { gte: startDate } },
                orderBy: { snapshotDate: "desc" },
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
    });

    // Compute metrics for every vault and assign composite score
    const entries: LeaderboardEntry[] = vaults.map((vault) => {
      const metrics = this.computeMetrics(vault, period, startDate);
      const compositeScore = this.computeCompositeScore(metrics);

      return {
        rank: 0, // assigned after sorting
        masterWallet: vault.masterWallet,
        vaultPda: vault.vaultPda,
        user: vault.user,
        currentTier: vault.currentTier,
        tierLabel: TIER_SHORT_LABELS[vault.currentTier] ?? "Unranked",
        tierShortLabel: TIER_SHORT_LABELS[vault.currentTier] ?? "Unranked",
        metrics,
        compositeScore,
      };
    });

    // Sort
    entries.sort((a, b) => {
      switch (sort) {
        case "pnl":
          return b.metrics.pnlUsd - a.metrics.pnlUsd;
        case "roi":
          return b.metrics.roiPct - a.metrics.roiPct;
        case "winRate":
          return b.metrics.winRatePct - a.metrics.winRatePct;
        case "maxDrawdown":
          // Lower drawdown is better — ascending
          return a.metrics.maxDrawdownPct - b.metrics.maxDrawdownPct;
        case "aum":
          return b.metrics.aumUsd - a.metrics.aumUsd;
        case "copiers":
          return b.metrics.activeCopiers - a.metrics.activeCopiers;
        case "volume":
          return b.metrics.volumeUsd - a.metrics.volumeUsd;
        default:
          return b.compositeScore - a.compositeScore;
      }
    });

    const total = entries.length;
    const paginated = entries.slice(offset, offset + limit).map((e, idx) => ({
      ...e,
      rank: offset + idx + 1,
    }));

    return { traders: paginated, total, page, limit };
  }

  // ── 2. Trader Spotlight ────────────────────────────────────────────────────

  async getSpotlight(): Promise<SpotlightResult> {
    const startDate = periodToStartDate("7d")!;

    const vaults = await prisma.masterExecutionVault.findMany({
      where: {
        isPaused: false,
        // Only consider vaults that have at least one snapshot this week
        performanceSnapshots: { some: { snapshotDate: { gte: startDate } } },
      },
      include: {
        user: {
          select: {
            walletAddress: true,
            displayName: true,
            avatar: true,
            isVerified: true,
          },
        },
        _count: { select: { copierVaults: true } },
        performanceSnapshots: {
          where: { snapshotDate: { gte: startDate } },
          orderBy: { snapshotDate: "desc" },
          select: {
            dailyVolumeUsd: true,
            dailyTrades: true,
            dailyWinningTrades: true,
            maxDrawdownBps: true,
            rolling30dAumUsd: true,
            copierRetentionBps: true,
          },
        },
      },
    });

    if (vaults.length === 0) {
      return { trader: null, week: currentWeekLabel(), highlights: [] };
    }

    // Rank vaults by 7-day composite score
    const scored = vaults
      .map((vault) => {
        const metrics = this.computeMetrics(vault, "7d", startDate);
        return { vault, metrics, score: this.computeCompositeScore(metrics) };
      })
      .sort((a, b) => b.score - a.score);

    const top = scored[0];
    const m = top.metrics;

    const entry: LeaderboardEntry = {
      rank: 1,
      masterWallet: top.vault.masterWallet,
      vaultPda: top.vault.vaultPda,
      user: top.vault.user,
      currentTier: top.vault.currentTier,
      tierLabel: TIER_SHORT_LABELS[top.vault.currentTier] ?? "Unranked",
      tierShortLabel: TIER_SHORT_LABELS[top.vault.currentTier] ?? "Unranked",
      metrics: m,
      compositeScore: top.score,
    };

    // Three highlight cards matching the Figma Trader Spotlight layout
    const highlights = [
      {
        label: "PNL (7D)",
        value: formatUsd(m.pnlUsd),
        subLabel: m.roiPct >= 0 ? `+${m.roiPct.toFixed(2)}%` : `${m.roiPct.toFixed(2)}%`,
      },
      {
        label: "Win Rate",
        value: `${m.winRatePct.toFixed(1)}%`,
        subLabel: `${m.totalTrades} trades`,
      },
      {
        label: "Max DD",
        value: `${m.maxDrawdownPct.toFixed(1)}%`,
        subLabel: "Max Drawdown",
      },
    ];

    return { trader: entry, week: currentWeekLabel(), highlights };
  }

  // ── 3. Trader ROI chart (3 / 7 / 14 / 22 / 30 day intervals) ──────────────

  async getTraderRoiChart(masterWallet: string): Promise<{ intervals: RoiInterval[] }> {
    const vault = await prisma.masterExecutionVault.findUnique({
      where: { masterWallet },
      select: {
        id: true,
        totalRealizedProfit: true,
        totalDeposits: true,
        rollingAumUsd: true,
      },
    });

    if (!vault) return { intervals: [] };

    const thirtyDaysAgo = periodToStartDate("30d")!;

    const snapshots = await prisma.performanceSnapshot.findMany({
      where: {
        masterExecutionVaultId: vault.id,
        snapshotDate: { gte: thirtyDaysAgo },
      },
      orderBy: { snapshotDate: "asc" },
      select: {
        snapshotDate: true,
        dailyVolumeUsd: true,
        dailyTrades: true,
        dailyWinningTrades: true,
        rolling30dAumUsd: true,
        winRateBps: true,
      },
    });

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    // Compute cumulative metrics at each checkpoint
    const intervals: RoiInterval[] = ROI_CHECKPOINTS.map((day) => {
      // "day 7" means "the state 7 days ago up until today" — inclusive
      // We're showing progress from 30d-ago to NOW, so day=30 is the full window
      const cutoff = new Date(today);
      cutoff.setUTCDate(cutoff.getUTCDate() - (30 - day));

      const relevant = snapshots.filter((s) => new Date(s.snapshotDate) <= cutoff);

      const cumulativeVolume = relevant.reduce((sum, s) => sum + toFloat(s.dailyVolumeUsd), 0);
      const totalTrades = relevant.reduce((sum, s) => sum + (s.dailyTrades ?? 0), 0);
      const winningTrades = relevant.reduce((sum, s) => sum + (s.dailyWinningTrades ?? 0), 0);
      const winRatePct = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;

      const latestSnap = relevant[relevant.length - 1];
      const latestAumUsd = latestSnap
        ? toFloat(latestSnap.rolling30dAumUsd)
        : toFloat(vault.rollingAumUsd);

      // ROI proxy: (win premium over 50%) × volume / AUM × scaling factor
      // Replace with `sum(realizedProfitUsd) / startAum` once schema adds PnL per snapshot
      const winPremium = Math.max(winRatePct / 100 - 0.5, 0);
      const estimatedRoiPct =
        latestAumUsd > 0 ? ((winPremium * cumulativeVolume * 0.03) / latestAumUsd) * 100 : 0;

      return {
        day,
        roiPct: parseFloat(estimatedRoiPct.toFixed(2)),
        volumeUsd: parseFloat(cumulativeVolume.toFixed(2)),
        winRatePct: parseFloat(winRatePct.toFixed(2)),
        aumUsd: parseFloat(latestAumUsd.toFixed(2)),
        cumulativeVolumeUsd: parseFloat(cumulativeVolume.toFixed(2)),
      };
    });

    return { intervals };
  }

  // ── 4. Alpha Signals grid ──────────────────────────────────────────────────

  async getAlphaSignals(): Promise<AlphaSignals> {
    const thirtyDaysAgo = periodToStartDate("30d")!;

    const [vaults, recentTrades, allCopierVaults] = await Promise.all([
      // Active master vaults for risk-ratio + volume calculation
      prisma.masterExecutionVault.findMany({
        where: { isPaused: false },
        select: {
          winRateBps: true,
          maxDrawdownBps: true,
          rollingVolumeUsd: true,
          totalVolume: true,
        },
      }),

      // Confirmed master trades in last 30 days for average hold time
      prisma.trade.findMany({
        where: {
          vaultType: "MASTER",
          status: "CONFIRMED",
          executedAt: { gte: thirtyDaysAgo },
          confirmedAt: { not: null },
        },
        select: { executedAt: true, confirmedAt: true },
        take: 2000, // cap for performance
      }),

      // All active copier vaults for Total Copier Equity
      prisma.copierVault.findMany({
        where: { isPaused: false },
        select: { balance: true },
      }),
    ]);

    // ── Risk-Adjusted Ratio
    // Simple ratio = mean(winRate%) / mean(maxDrawdown%) across all active vaults.
    // Higher = better (high win, low drawdown). Analogous to a simplified Sharpe.
    const ratios = vaults
      .filter((v) => v.maxDrawdownBps > 0 && v.winRateBps > 0)
      .map((v) => v.winRateBps / 100 / (v.maxDrawdownBps / 100));

    const avgRiskRatio = ratios.length > 0 ? ratios.reduce((s, r) => s + r, 0) / ratios.length : 0;

    const riskStatus: AlphaSignals["riskAdjustedRatio"]["status"] =
      avgRiskRatio >= 3 ? "OPTIMAL" : avgRiskRatio >= 1.5 ? "STABLE" : "WARNING";

    // ── Average Trade Hold (hours)
    // Time between executedAt and confirmedAt, excluding outliers
    const holdTimes = recentTrades
      .filter((t) => t.confirmedAt !== null)
      .map((t) => {
        const ms = new Date(t.confirmedAt!).getTime() - new Date(t.executedAt).getTime();
        return ms / (1000 * 60 * 60); // → hours
      })
      .filter((h) => h >= 0 && h <= 168); // 0 to 7 days — exclude outliers

    const avgHoldHours =
      holdTimes.length > 0 ? holdTimes.reduce((s, h) => s + h, 0) / holdTimes.length : 0;

    // Stable = 1–24h (intraday to overnight), Optimal = > 1h (position trades)
    const holdStatus: AlphaSignals["avgTradeHoldHours"]["status"] =
      avgHoldHours >= 1 ? "STABLE" : "OPTIMAL";

    // ── Total Copier Equity
    // Sum all copier vault balances (lamports) → SOL → USD.
    // Uses a fixed SOL price. In production, expose analyticsAggregationService
    // cachedSolPriceUsd via an injected dependency or shared cache.
    const totalLamports = allCopierVaults.reduce((sum, cv) => sum + toNum(cv.balance), 0);
    const totalSol = totalLamports / 1e9;
    const SOL_PRICE_USD = 150; // TODO: inject from analyticsAggregationService
    const totalCopierEquityUsd = totalSol * SOL_PRICE_USD;

    // ── 30-day Protocol Volume
    const protocolVolumeUsd30d = vaults.reduce((sum, v) => sum + toFloat(v.rollingVolumeUsd), 0);

    // ── All-time Protocol Volume
    const protocolVolumeUsdAllTime = vaults.reduce((sum, v) => sum + toFloat(v.totalVolume), 0);

    return {
      riskAdjustedRatio: {
        value: parseFloat(avgRiskRatio.toFixed(1)),
        label: "Risk-Adjusted Ratio",
        status: riskStatus,
      },
      avgTradeHoldHours: {
        value: parseFloat(avgHoldHours.toFixed(1)),
        label: "Average Trade Hold",
        status: holdStatus,
      },
      totalCopierEquityUsd: {
        value: parseFloat(totalCopierEquityUsd.toFixed(0)),
        formatted: formatUsd(totalCopierEquityUsd),
        // TODO: compare to prior period value stored in a protocol snapshot
        status: "GROWING",
      },
      totalActiveMasters: vaults.length,
      totalActiveCopiers: allCopierVaults.length,
      protocolVolumeUsd30d: parseFloat(protocolVolumeUsd30d.toFixed(0)),
      protocolVolumeUsdAllTime: parseFloat(protocolVolumeUsdAllTime.toFixed(0)),
    };
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  /**
   * Compute display metrics for a vault.
   *
   * All-time  → read directly from MasterExecutionVault columns (pre-computed by analytics service).
   * Period    → aggregate from PerformanceSnapshot rows for that window.
   *             PnL is the all-time value because the schema has no per-snapshot PnL column yet.
   */
  private computeMetrics(vault: any, period: Period, startDate: Date | null): TraderMetrics {
    if (period === "all" || !startDate) {
      return {
        volumeUsd: toFloat(vault.rollingVolumeUsd),
        winRatePct: vault.winRateBps / 100,
        maxDrawdownPct: vault.maxDrawdownBps / 100,
        aumUsd: toFloat(vault.rollingAumUsd),
        // totalRealizedProfit is stored in micro-USD on-chain
        pnlUsd: toNum(vault.totalRealizedProfit) / 1_000_000,
        roiPct:
          toNum(vault.totalDeposits) > 100_000 // min $100k deposit to compute ROI
            ? (toNum(vault.totalRealizedProfit) / 1_000_000 / toNum(vault.totalDeposits)) * 100
            : 0,
        activeCopiers: vault._count?.copierVaults ?? 0,
        totalTrades: vault.totalTrades ?? 0,
        copierRetentionPct: vault.copierRetentionBps / 100,
        daysActive: vault.daysActive ?? 0,
      };
    }

    // Period-specific: aggregate snapshot rows
    const snaps: any[] = vault.performanceSnapshots ?? [];

    const volumeUsd = snaps.reduce((s, snap) => s + toFloat(snap.dailyVolumeUsd), 0);
    const totalTrades = snaps.reduce((s, snap) => s + (snap.dailyTrades ?? 0), 0);
    const winningTrades = snaps.reduce((s, snap) => s + (snap.dailyWinningTrades ?? 0), 0);
    const winRateBps =
      totalTrades > 0
        ? Math.round((winningTrades / totalTrades) * 10_000)
        : (vault.winRateBps ?? 0);

    // maxDrawdown: take the worst value seen in the period
    const maxDrawdownBps =
      snaps.length > 0
        ? Math.max(...snaps.map((s) => s.maxDrawdownBps ?? 0))
        : (vault.maxDrawdownBps ?? 0);

    // AUM: most recent snapshot
    const latestSnap = snaps[0]; // ordered desc
    const aumUsd = latestSnap ? toFloat(latestSnap.rolling30dAumUsd) : toFloat(vault.rollingAumUsd);

    const copierRetentionBps = latestSnap?.copierRetentionBps ?? vault.copierRetentionBps ?? 0;

    // PnL: use all-time vault value (see module comment)
    const pnlUsd = toNum(vault.totalRealizedProfit) / 1_000_000;
    const totalDepositsUsd = toNum(vault.totalDeposits) || aumUsd; // default to AUM if no deposits recorded

    return {
      volumeUsd,
      winRatePct: winRateBps / 100,
      maxDrawdownPct: maxDrawdownBps / 100,
      aumUsd,
      pnlUsd,
      roiPct: totalDepositsUsd > 100_000 ? (pnlUsd / totalDepositsUsd) * 100 : 0,
      activeCopiers: vault._count?.copierVaults ?? 0,
      totalTrades,
      copierRetentionPct: copierRetentionBps / 100,
      daysActive: vault.daysActive ?? 0,
    };
  }

  /**
   * Composite performance score (roughly 0–100).
   *
   * Weights:
   *   40% — win rate       (performance quality)
   *   25% — log(volume)    (scale / market activity)
   *   20% — log(copiers)   (social proof / trust)
   *   15% — drawdown penalty (risk control)
   */
  private computeCompositeScore(m: TraderMetrics): number {
    const winScore = (m.winRatePct / 100) * 40;
    const volumeScore = Math.log1p(m.volumeUsd / 10_000) * 0.25 * 25;
    const copierScore = Math.log1p(m.activeCopiers) * 0.2 * 20;
    const drawdownPenalty = (m.maxDrawdownPct / 100) * 15;

    return Math.max(0, winScore + volumeScore + copierScore - drawdownPenalty);
  }
}

export const leaderboardService = new LeaderboardService();
