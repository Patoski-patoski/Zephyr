// backend/src/services/AnalyticsAggregationService.ts
//
// Week 9 — M3 Analytics
//
// Runs once per day (and on-demand) for every active master vault.
// Computes six rolling metrics that the smart contract needs as TradeParams
// so it can run calculate_trader_tier() inside call_trade without touching
// any off-chain history directly.
//
// Writes:
//   1. PerformanceSnapshot — one row per vault per calendar day (idempotent upsert)
//   2. MasterExecutionVault — six rolling metric columns updated atomically
//
// Does NOT write TierHistoryEntry — those come from the on-chain indexer
// catching TierUpgradedEvent / TierDowngradeStagedEvent / TierDowngradeApprovedEvent.

import { Decimal } from "@prisma/client/runtime/client";
import { prisma } from "@zephyr/db";
import { fetchPythPrice, logger } from "@zephyr/core";

const log = logger.child({ module: "AnalyticsAggregationService" });

const POLL_INTERVAL_MS = 24 * 60 * 60 * 1_000; // 24 hours
const ROLLING_DAYS = 30; // 30 days
const BPS_MULTIPLIER = 10_000; // 1% = 10000 bps

// Pyth SOL/USD feed (devnet + mainnet share the same feed ID)
const SOL_FEED_ID =
  "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

interface DailyTradeStats {
  dailyTrades: number;
  dailyWinningTrades: number;
  dailyVolumeUsd: number; // sum(amountInDecimal) today * SOL price
  dailyFeesEarnedRaw: bigint; // sum(amountInRaw) today (lamports, platform portion)
}

interface VaultMetrics {
  daysActive: number;
  winRateBps: number;
  rolling30dVolumeUsd: number;
  rollingAumUsd: number;
  maxDrawdownBps: number;
  copierRetentionBps: number;
  copierCount: number;
}

// Prisma $queryRaw returns bigint for ::bigint casts
interface WinRateRaw {
  winning: bigint;
  total: bigint;
}

// Decimal columns come back as strings from raw queries
interface VolumeSumRaw {
  vol: string | null;
}

// interface FeeSumRaw {
//   fees: string | null;
// }

class AnalyticsAggregationService {
  private isRunning: boolean = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  // Cached SOL price for the current run cycle so every vault uses
  // the same price and we don't hammer Pyth with one request per vault.
  private cachedSolPriceUsd: number = 0;

  public start(): void {
    if (this.isRunning) {
      log.warn("AnalyticsAggregationService already running");
      return;
    }
    this.isRunning = true;
    log.info(
      `📊 AnalyticsAggregationService starting (poll every ${POLL_INTERVAL_MS / 3_600_000}h)`,
    );

    // Run once immediately so the first batch isn't deffered 24 hours
    this.runDailyAggregation().catch((err) =>
      log.error("Initial analytics aggregation failed", {
        message: err.message,
      }),
    );

    this.pollTimer = setInterval(() => {
      this.runDailyAggregation().catch((err) =>
        log.error("Scheduled analytics aggregation failed", {
          message: err.message,
        }),
      );
    }, POLL_INTERVAL_MS);
  }

  public stop(): void {
    this.isRunning = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    log.info("🛑 AnalyticsAggregationService stopped");
  }

  /**
   * Aggregate every active master vault.
   * Called by the daily cron and exposed for health/debug routes.
   */
  public async runDailyAggregation(): Promise<void> {
    if (!this.isRunning) return;

    log.info("🔄 Starting daily analytics aggregation run…");
    const started = Date.now();

    // Fetch oracle price once - reused across all vaults this cycle
    this.cachedSolPriceUsd = await this.fetchSolPrice();
    log.info("Oracle price fetched", { solPriceUsd: this.cachedSolPriceUsd });

    // Aggregate for "yesterday" (the most recent completed UTC day)
    const snapshotDate = this.daysAgoUtcMidnight(1);
    const endDate = this.todayUtcMidnight();

    const vaults = await prisma.masterExecutionVault.findMany({
      where: { isPaused: false },
      select: {
        id: true,
        vaultPda: true,
        masterWallet: true,
        createdAt: true,
        currentTier: true,
        highWaterMark: true,
        totalRealizedProfit: true,
        totalTrades: true,
      },
    });

    log.info(
      `Found ${vaults.length} active master vault(s) to aggregate for ${snapshotDate.toISOString().split("T")[0]}`,
    );

    let succeeded = 0;
    let failed = 0;

    for (const vault of vaults) {
      try {
        await this.aggregateVault(vault, snapshotDate, endDate);
        succeeded++;
      } catch (err: any) {
        failed++;
        log.error("Failed to aggregate vault", {
          vaultPda: vault.vaultPda,
          message: err.message,
        });
      }
    }

    const elapsed = Date.now() - started;
    log.info(
      `✅ Aggregation run complete in ${elapsed}ms — ${succeeded} succeeded, ${failed} failed`,
    );
  }

  /**
   * Aggregate a single vault by its database id.
   * Exposed for on-demand calls from the tier API endpoint so callers can
   * force a metric refresh before reading tier state.
   */
  public async runForVault(masterExecutionVaultId: string): Promise<void> {
    const vault = await prisma.masterExecutionVault.findUnique({
      where: { id: masterExecutionVaultId },
      select: {
        id: true,
        vaultPda: true,
        masterWallet: true,
        createdAt: true,
        currentTier: true,
        highWaterMark: true,
        totalRealizedProfit: true,
        totalTrades: true,
      },
    });

    if (!vault) {
      log.warn("runForVault: vault not found", { masterExecutionVaultId });
      return;
    }

    // Use cached price if avaialable (called during a cron cycle), else fetch fresh
    if (this.cachedSolPriceUsd === 0) {
      this.cachedSolPriceUsd = await this.fetchSolPrice();
    }

    // For on-demand, we aggregate "today so far" into today's snapshot row
    const today = this.todayUtcMidnight();
    const now = new Date();
    await this.aggregateVault(vault, today, now);
  }

  private async aggregateVault(
    vault: {
      id: string;
      vaultPda: string;
      masterWallet: string;
      createdAt: Date;
      currentTier: number;
      highWaterMark: bigint;
      totalRealizedProfit: bigint;
      totalTrades: number;
    },
    snapshotDate: Date,
    endDate: Date,
  ): Promise<void> {
    const rollingSince = this.daysAgoUtcMidnight(ROLLING_DAYS);

    log.debug("Aggregating vault", {
      vaultPda: vault.vaultPda,
      snapshotDate,
      endDate,
    });

    const [
      winRateBps,
      rolling30dVolumeUsd,
      rollingAumUsd,
      maxDrawdownBps,
      copierRetentionBps,
      copierCount,
      dailyStats,
    ] = await Promise.all([
      this.computerWinRate(vault.id),
      this.computeRollingVolume(vault.id, rollingSince, this.cachedSolPriceUsd),
      this.computeRollingAum(vault.id, this.cachedSolPriceUsd),
      this.computeMaxDrawdown(vault.id),
      this.computeCopierRetention(vault.id),
      this.countActiveCopiers(vault.id),
      this.computeDailyTradeStats(
        vault.id,
        snapshotDate,
        endDate,
        this.cachedSolPriceUsd,
      ),
    ]);

    const daysActive = this.computeDaysActive(vault.createdAt);

    const metrics: VaultMetrics = {
      daysActive,
      winRateBps,
      rolling30dVolumeUsd,
      rollingAumUsd,
      maxDrawdownBps,
      copierRetentionBps,
      copierCount,
    };

    log.debug("Metrics computed", { vaultPda: vault.vaultPda, metrics });

    // Write both recors atomically (independent - one failure kept local)
    await Promise.all([
      this.writeDailySnapShot({
        masterExecutionVaultId: vault.id,
        snapshotDate,
        metrics,
        dailyStats,
        tierAtSnapshot: vault.currentTier,
        totalRealizedProfit: vault.totalRealizedProfit
          ? Number(vault.totalRealizedProfit)
          : 0,
        totalTradesLifetime: vault.totalTrades,
      }),
      this.updateVaultMetrics(vault.id, metrics),
    ]);

    log.info("✅ Vault aggregated", {
      vaultPda: vault.vaultPda,
      tier: vault.currentTier,
      snapshotDate: snapshotDate.toISOString().split("T")[0],
    });
  }

  // Metric Computations
  /***
   * Win rate across all-time confirmed master trades.
   * "Winning" = realizedProfit > 0 (the on-chain program tracks actual P&L).
   * For BUY trades, realizedProfit is 0 (no P&L until sell).
   * Only SELL/PARTIAL_SELL trades contribute to win rate.
   *
   * Returns basis points: 10_000 = 100%.
   */
  private async computerWinRate(
    masterExecutionVaultId: string,
  ): Promise<number> {
    try {
      const rows = await prisma.$queryRaw<WinRateRaw[]>`
        SELECT 
          COUNT(*) FILTER (WHERE realized_profit_raw > 0)::bigint AS winning,
          COUNT(*) FILTER (WHERE trade_type IN ('SELL', 'PARTIAL_SELL'))::bigint AS total
          FROM trades
          WHERE master_execution_vault_id = ${masterExecutionVaultId}
          AND status = 'CONFIRMED'
          AND vault_type = 'MASTER'
          AND trade_type IN ('SELL', 'PARTIAL_SELL')
      `;

      const row = rows[0];
      if (!row || row.total === 0n) return 0;

      return Math.round(
        (Number(row.winning) / Number(row.total)) * BPS_MULTIPLIER,
      );
    } catch (err: any) {
      log.warn("computeWinRate failed, returning 0", { message: err.message });
      return 0;
    }
  }

  /**
   * 30-day rolling volume in USD
   * amountInDecimal is stored in SOL (already divided by 1e9 at event-handler time)
   * Multiply by the cached SOL/USD oracle price to get USD.
   */
  private async computeRollingVolume(
    masterExecutionVaultId: string,
    sinceDate: Date,
    solPriceUsd: number,
  ): Promise<number> {
    try {
      const rows = await prisma.$queryRaw<VolumeSumRaw[]>`
        SELECT SUM(amount_in_decimal)::text AS vol
        FROM trades
        WHERE master_execution_vault_id = ${masterExecutionVaultId}
        AND status = 'CONFIRMED'
        AND vault_type = 'MASTER'
        AND executed_at >= ${sinceDate}
      `;

      const volSol = parseFloat(rows[0]?.vol ?? "0") || 0;
      return parseFloat((volSol * solPriceUsd).toFixed(2));
    } catch (err: any) {
      log.warn("computeRollingVolume failed, returning 0", {
        message: err.message,
      });
      return 0;
    }
  }

  /**
   * Current AUM in USD.
   * AUM = total balance accross all non-paused copier vaults following this master.
   * Balance is stored in lamports (u64), so divide by 1e9 to get SOL,
   * then multiply by the cached SOL/USD oracle price to get USD.
   */
  private async computeRollingAum(
    masterExecutionVaultId: string,
    solPriceUsd: number,
  ): Promise<number> {
    try {
      const [copierVaults, masterVault] = await Promise.all([
        prisma.copierVault.findMany({
          where: { masterExecutionVaultId, isPaused: false },
          select: { balance: true },
        }),
        prisma.masterExecutionVault.findUnique({
          where: { id: masterExecutionVaultId },
          select: { balance: true },
        }),
      ]);

      const copierLamports = copierVaults.reduce(
        (sum, cv) => sum + BigInt(cv.balance),
        0n,
      );
      const masterLamports = masterVault ? BigInt(masterVault.balance) : 0n;
      const totalLamports = copierLamports + masterLamports;
      const aumSol = Number(totalLamports) / 1e9;
      return parseFloat((aumSol * solPriceUsd).toFixed(2));
    } catch (err: any) {
      log.warn("computeRollingAum failed, returning 0", {
        message: err.message,
      });
      return 0;
    }
  }

  /**
   * Maximum peak-to-through drawdown across all historical snapshots.
   * Algotithm: walk snapshots in chronological order, track running peak,
   * compute through relative to that peak, keep the worst(highest) value.
   *
   * First run (no snapshot yet): returns 0 so the vaul can still qualify.
   *
   * Returns basis point: 10_000 = 100% drawdown
   */
  public async computeMaxDrawdown(
    masterExecutionVaultId: string,
  ): Promise<number> {
    try {
      const snapshots = await prisma.performanceSnapshot.findMany({
        where: { masterExecutionVaultId },
        orderBy: { snapshotDate: "asc" },
        select: { rolling30dAumUsd: true },
      });

      if (snapshots.length < 2) return 0;

      let peak = 0;
      let maxDrawdownBps = 0;

      for (const snap of snapshots) {
        const aum = parseFloat(snap.rolling30dAumUsd.toString());
        if (aum > peak) {
          peak = aum;
        } else if (peak > 0) {
          const drawdownBps = Math.round(
            ((peak - aum) / peak) * BPS_MULTIPLIER,
          );
          if (drawdownBps > maxDrawdownBps) {
            maxDrawdownBps = drawdownBps;
          }
        }
      }
      return maxDrawdownBps;
    } catch (err: any) {
      log.warn("computeMaxDrawdown failed, returning 0", {
        message: err.message,
      });
      return 0;
    }
  }

  /**
   * Copier retention in basis points.
   * Measures what fraction of all copiers who ever followed this master
   * are still actively copying (not paused, copyActive = true).
   *
   * If no copiers have ever joined: returns 0 (treated as no data).
   * If all remaining copiers are active: returns 10_000.
   */

  private async computeCopierRetention(
    masterExecutionVaultId: string,
  ): Promise<number> {
    try {
      const [everJoined, stillActive] = await Promise.all([
        prisma.copierVault.count({
          where: { masterExecutionVaultId },
        }),
        prisma.copierVault.count({
          where: { masterExecutionVaultId, isPaused: false, copyActive: true },
        }),
      ]);

      if (everJoined === 0) return 0;
      return Math.round((stillActive / everJoined) * BPS_MULTIPLIER);
    } catch (err: any) {
      log.warn("computeCopierRetention failed, returning 0", {
        message: err.message,
      });
      return 0;
    }
  }

  /**
   * Current active copier count (not paused, copyActive = true).
   * Stored in the snapshot for leaderboard disply.
   */
  private async countActiveCopiers(
    masterExecutionVaultId: string,
  ): Promise<number> {
    try {
      return await prisma.copierVault.count({
        where: { masterExecutionVaultId, isPaused: false, copyActive: true },
      });
    } catch (err: any) {
      log.warn("countActiveCopiers failed, returning 0", {
        message: err.message,
      });
      return 0;
    }
  }

  /**
   * Stats for a specific date range (usually yesterday 00:00 to today 00:00).
   */
  private async computeDailyTradeStats(
    masterExecutionVaultId: string,
    startDate: Date,
    endDate: Date,
    solPriceUsd: number,
  ): Promise<DailyTradeStats> {
    try {
      // fetch trades within the range
      const rangeTrades = await prisma.trade.findMany({
        where: {
          masterExecutionVaultId,
          vaultType: "MASTER",
          status: "CONFIRMED",
          executedAt: { gte: startDate, lt: endDate },
        },
        select: {
          amountInDecimal: true,
          amountInRaw: true,
          realizedProfitRaw: true,
          tradeType: true,
        },
      });

      let dailyWinningTrades = 0;
      let dailyVolSol = 0;
      let dailyFeesLamports = 0n;

      for (const trade of rangeTrades) {
        const inDec = parseFloat(trade.amountInDecimal.toString());

        // Only SELL/PARTIAL_SELL trades can be winning (buys have 0 P&L)
        if (
          (trade.tradeType === "SELL" || trade.tradeType === "PARTIAL_SELL") &&
          trade.realizedProfitRaw &&
          trade.realizedProfitRaw > 0n
        ) {
          dailyWinningTrades++;
        }

        dailyVolSol += inDec;

        // Use amountInRaw (lamports) as a fee Proxy - in M4 this will be the
        // actual platform fee extracted from the FeeCollectedEvent.
        dailyFeesLamports += BigInt(trade.amountInRaw ?? 0n);
      }

      return {
        dailyTrades: rangeTrades.length,
        dailyWinningTrades,
        dailyVolumeUsd: parseFloat((dailyVolSol * solPriceUsd).toFixed(2)),
        dailyFeesEarnedRaw: dailyFeesLamports,
      };
    } catch (err: any) {
      log.warn("computeDailyTradeStats failed, returning zeros", {
        message: err.message,
      });
      return {
        dailyTrades: 0,
        dailyWinningTrades: 0,
        dailyVolumeUsd: 0,
        dailyFeesEarnedRaw: 0n,
      };
    }
  }

  /**
   * Number of whole calender days since the vault was created on-chain.
   * Used directly as Tradeparams.days_active in call_trade.
   */
  private computeDaysActive(vaultCreatedAt: Date): number {
    const msPerDay = 24 * 60 * 60 * 1_000;
    return Math.floor((Date.now() - vaultCreatedAt.getTime()) / msPerDay);
  }

  // Database writes
  /**
   * Upsert today's PerformanceSnapshot.
   * Safe to call multiple times a day - Second call overwrites with latest figures
   */
  private async writeDailySnapShot(params: {
    masterExecutionVaultId: string;
    snapshotDate: Date;
    metrics: VaultMetrics;
    dailyStats: DailyTradeStats;
    tierAtSnapshot: number;
    totalRealizedProfit: number;
    totalTradesLifetime: number;
  }): Promise<void> {
    const {
      masterExecutionVaultId,
      snapshotDate,
      metrics,
      dailyStats,
      tierAtSnapshot,
      totalRealizedProfit,
      totalTradesLifetime,
    } = params;

    const data = {
      masterExecutionVaultId,
      snapshotDate,
      dailyVolumeUsd: new Decimal(dailyStats.dailyVolumeUsd.toFixed(2)),
      dailyTrades: dailyStats.dailyTrades,
      dailyWinningTrades: dailyStats.dailyWinningTrades,
      dailyFeesEarnedRaw: dailyStats.dailyFeesEarnedRaw,
      rolling30dVolumeUsd: new Decimal(metrics.rolling30dVolumeUsd.toFixed(2)),
      rolling30dAumUsd: new Decimal(metrics.rollingAumUsd.toFixed(2)),
      totalTradesLifetime,
      winRateBps: metrics.winRateBps,
      maxDrawdownBps: metrics.maxDrawdownBps,
      copierCount: metrics.copierCount,
      copierRetentionBps: metrics.copierRetentionBps,
      // totalRealizedProfit is stored in lamports (BigInt from on-chain).
      // Divide by 1e9 to convert lamports → SOL.
      // Column name kept as-is for schema compatibility; value is SOL, not USD.
      cumulativeRealizedProfitUsd: new Decimal(
        (totalRealizedProfit / 1_000_000_000).toFixed(9),
      ),
      tierAtSnapshot,
    };

    await prisma.performanceSnapshot.upsert({
      where: {
        vault_snapshot_date: {
          masterExecutionVaultId,
          snapshotDate,
        },
      },
      create: data,
      update: {
        // On re-run for the sme day: update all fields with latest figures
        dailyVolumeUsd: data.dailyVolumeUsd,
        dailyTrades: data.dailyTrades,
        dailyWinningTrades: data.dailyWinningTrades,
        dailyFeesEarnedRaw: data.dailyFeesEarnedRaw,
        rolling30dVolumeUsd: data.rolling30dVolumeUsd,
        rolling30dAumUsd: data.rolling30dAumUsd,
        totalTradesLifetime: data.totalTradesLifetime,
        winRateBps: data.winRateBps,
        maxDrawdownBps: data.maxDrawdownBps,
        copierCount: data.copierCount,
        copierRetentionBps: data.copierRetentionBps,
        cumulativeRealizedProfitUsd: data.cumulativeRealizedProfitUsd,
        tierAtSnapshot: data.tierAtSnapshot,
      },
    });
  }

  /**
   * Overwrite the six rolling metric columns on MasterExecutionVault.
   * These are the value the backend passes verbatim into call_trade as TradeParams.
   */
  private async updateVaultMetrics(
    masterExecutionVaultId: string,
    metrics: VaultMetrics,
  ): Promise<void> {
    await prisma.masterExecutionVault.update({
      where: { id: masterExecutionVaultId },
      data: {
        daysActive: metrics.daysActive,
        rollingVolumeUsd: new Decimal(metrics.rolling30dVolumeUsd.toFixed(2)),
        rollingAumUsd: new Decimal(metrics.rollingAumUsd.toFixed(2)),
        winRateBps: metrics.winRateBps,
        maxDrawdownBps: metrics.maxDrawdownBps,
        copierRetentionBps: metrics.copierRetentionBps,
      },
    });
  }

  // Oracle

  /**
   * Fetch SOL/USD price from Pyth via Hermes REST API.
   * On failure: returns the last cached price (Or 0 on first-ever failure).
   * Callers should treat 0 as "oracle unavailable" and log a warning.
   */
  public async fetchSolPrice(): Promise<number> {
    try {
      const { microUsd } = await fetchPythPrice(SOL_FEED_ID);
      // microUsd: 1_000_000 = $1.00 -> divide by 1e6 to get dollars
      const priceUsd = Number(microUsd) / 1_000_000;
      this.cachedSolPriceUsd = priceUsd;
      return priceUsd;
    } catch (err: any) {
      log.warn("Failed to fetch SOL price from Pyth, using cached value", {
        cached: this.cachedSolPriceUsd,
        message: err.message,
      });
      return this.cachedSolPriceUsd;
    }
  }

  // ── Date helpers

  /** UTC midnight of today — used as the upsert key for PerformanceSnapshot. */
  private todayUtcMidnight(): Date {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }

  /** UTC midnight N days ago — used as the lower bound for rolling windows. */
  private daysAgoUtcMidnight(days: number): Date {
    const d = this.todayUtcMidnight();
    d.setUTCDate(d.getUTCDate() - days);
    return d;
  }

  // ── Stats

  public async getStats(): Promise<{
    isRunning: boolean;
    cachedSolPriceUsd: number;
    totalVaultsTracked: number;
    snapshotsToday: number;
  }> {
    try {
      const today = this.todayUtcMidnight();
      const [totalVaultsTracked, snapshotsToday] = await Promise.all([
        prisma.masterExecutionVault.count({ where: { isPaused: false } }),
        prisma.performanceSnapshot.count({ where: { snapshotDate: today } }),
      ]);
      return {
        isRunning: this.isRunning,
        cachedSolPriceUsd: this.cachedSolPriceUsd,
        totalVaultsTracked,
        snapshotsToday,
      };
    } catch (err: any) {
      log.error("getStats failed", { message: err.message });
      return {
        isRunning: this.isRunning,
        cachedSolPriceUsd: this.cachedSolPriceUsd,
        totalVaultsTracked: 0,
        snapshotsToday: 0,
      };
    }
  }
}

export const analyticsAggregationService = new AnalyticsAggregationService();
