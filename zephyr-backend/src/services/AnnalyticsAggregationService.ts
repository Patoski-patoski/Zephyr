// AnalyticsAggregationService.ts
//
// Apply this file to BOTH:
//   zephyr-backend/src/services/AnnalyticsAggregationService.ts
//   zephyr-analytics/src/services/AnnalyticsAggregationService.ts
//

import { Decimal } from "@prisma/client/runtime/client";
import { prisma } from "@zephyr/db";
import { fetchPythPrice } from "../utils/orcale";
import logger from "../config/logger";

const log = logger.child({ module: "AnalyticsAggregationService" });

const POLL_INTERVAL_MS = 24 * 60 * 60 * 1_000;
const ROLLING_DAYS = 30;
const BPS_MULTIPLIER = 10_000;

const SOL_FEED_ID = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

interface DailyTradeStats {
  dailyTrades: number;
  dailyWinningTrades: number;
  dailyVolumeUsd: number;
  dailyFeesEarnedRaw: bigint;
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

interface WinRateRaw {
  winning: bigint;
  total: bigint;
}

interface VolumeSumRaw {
  vol: string | null;
}

class AnalyticsAggregationService {
  private isRunning: boolean = false;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private cachedSolPriceUsd: number = 0;

  // ── Public: Lifecycle

  public start(): void {
    if (this.isRunning) {
      log.warn("AnalyticsAggregationService already running");
      return;
    }
    this.isRunning = true;
    log.info(
      `📊 AnalyticsAggregationService starting (poll every ${POLL_INTERVAL_MS / 3_600_000}h)`,
    );

    this.runDailyAggregation().catch((err) =>
      log.error("Initial analytics aggregation failed", { message: err.message }),
    );

    this.pollTimer = setInterval(() => {
      this.runDailyAggregation().catch((err) =>
        log.error("Scheduled analytics aggregation failed", { message: err.message }),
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

  // ── Public: SOL price getter
  //
  // Exposed so other services (e.g. LeaderboardService) can obtain the
  // cached oracle price without triggering a new Pyth HTTP request.
  // Returns 0 if the service has not yet completed its first price fetch.

  public getSolPriceUsd(): number {
    return this.cachedSolPriceUsd;
  }

  // ── Public: On-demand aggregation

  public async runDailyAggregation(): Promise<void> {
    if (!this.isRunning) return;

    log.info("🔄 Starting daily analytics aggregation run…");
    const started = Date.now();

    this.cachedSolPriceUsd = await this.fetchSolPrice();
    log.info("Oracle price fetched", { solPriceUsd: this.cachedSolPriceUsd });

    const vaults = await prisma.masterExecutionVault.findMany({
      where: { isPaused: false },
      select: {
        id: true,
        vaultPda: true,
        masterWallet: true,
        createdAt: true,
        currentTier: true,
        highWaterMark: true,
        totalRealizedProfit: true, // BigInt, micro-USD — snapshotted per day
      },
    });

    log.info(`Found ${vaults.length} active master vault(s) to aggregate`);

    let succeeded = 0;
    let failed = 0;

    for (const vault of vaults) {
      try {
        await this.aggregateVault(vault);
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
      },
    });

    if (!vault) {
      log.warn("runForVault: vault not found", { masterExecutionVaultId });
      return;
    }

    if (this.cachedSolPriceUsd === 0) {
      this.cachedSolPriceUsd = await this.fetchSolPrice();
    }

    await this.aggregateVault(vault);
  }

  // ── Private: Core aggregation

  private async aggregateVault(vault: {
    id: string;
    vaultPda: string;
    masterWallet: string;
    createdAt: Date;
    currentTier: number;
    highWaterMark: bigint;
    totalRealizedProfit: bigint;
  }): Promise<void> {
    const today = this.todayUtcMidnight();
    const sinceDate = this.daysAgoUtcMidnight(ROLLING_DAYS);

    log.debug("Aggregating vault", { vaultPda: vault.vaultPda, today, sinceDate });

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
      this.computeRollingVolume(vault.id, sinceDate, this.cachedSolPriceUsd),
      this.computeRollingAum(vault.id, this.cachedSolPriceUsd),
      this.computeMaxDrawdown(vault.id),
      this.computeCopierRetention(vault.id),
      this.countActiveCopiers(vault.id),
      this.computeDailyTradeStats(vault.id, today, this.cachedSolPriceUsd),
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

    await Promise.all([
      this.writeDailySnapShot({
        masterExecutionVaultId: vault.id,
        today,
        metrics,
        dailyStats,
        tierAtSnapshot: vault.currentTier,
        totalRealizedProfit: vault.totalRealizedProfit, // ← NEW: pass through for snapshot
      }),
      this.updateVaultMetrics(vault.id, metrics),
    ]);

    log.info("✅ Vault aggregated", { vaultPda: vault.vaultPda, tier: vault.currentTier });
  }

  // ── Private: Metric computations

  private async computerWinRate(masterExecutionVaultId: string): Promise<number> {
    try {
      const rows = await prisma.$queryRaw<WinRateRaw[]>`
        SELECT
          COUNT(*) FILTER (WHERE amount_out_decimal > amount_in_decimal)::bigint AS winning,
          COUNT(*)::bigint AS total
        FROM trades
        WHERE master_execution_vault_id = ${masterExecutionVaultId}
          AND status = 'CONFIRMED'
          AND vault_type = 'MASTER'
      `;

      const row = rows[0];
      if (!row || row.total === 0n) return 0;
      return Math.round((Number(row.winning) / Number(row.total)) * BPS_MULTIPLIER);
    } catch (err: any) {
      log.warn("computeWinRate failed, returning 0", { message: err.message });
      return 0;
    }
  }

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
      log.warn("computeRollingVolume failed, returning 0", { message: err.message });
      return 0;
    }
  }

  private async computeRollingAum(
    masterExecutionVaultId: string,
    solPriceUsd: number,
  ): Promise<number> {
    try {
      const copierVaults = await prisma.copierVault.findMany({
        where: { masterExecutionVaultId, isPaused: false },
        select: { balance: true },
      });

      const totalLamports = copierVaults.reduce((sum, cv) => sum + BigInt(cv.balance), 0n);
      const aumSol = Number(totalLamports) / 1e9;
      return parseFloat((aumSol * solPriceUsd).toFixed(2));
    } catch (err: any) {
      log.warn("computeRollingAum failed, returning 0", { message: err.message });
      return 0;
    }
  }

  public async computeMaxDrawdown(masterExecutionVaultId: string): Promise<number> {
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
          const drawdownBps = Math.round(((peak - aum) / peak) * BPS_MULTIPLIER);
          if (drawdownBps > maxDrawdownBps) maxDrawdownBps = drawdownBps;
        }
      }

      return maxDrawdownBps;
    } catch (err: any) {
      log.warn("computeMaxDrawdown failed, returning 0", { message: err.message });
      return 0;
    }
  }

  private async computeCopierRetention(masterExecutionVaultId: string): Promise<number> {
    try {
      const [everJoined, stillActive] = await Promise.all([
        prisma.copierVault.count({ where: { masterExecutionVaultId } }),
        prisma.copierVault.count({
          where: { masterExecutionVaultId, isPaused: false, copyActive: true },
        }),
      ]);

      if (everJoined === 0) return 0;
      return Math.round((stillActive / everJoined) * BPS_MULTIPLIER);
    } catch (err: any) {
      log.warn("computeCopierRetention failed, returning 0", { message: err.message });
      return 0;
    }
  }

  private async countActiveCopiers(masterExecutionVaultId: string): Promise<number> {
    try {
      return prisma.copierVault.count({
        where: { masterExecutionVaultId, isPaused: false, copyActive: true },
      });
    } catch (err: any) {
      log.warn("countActiveCopiers failed, returning 0", { message: err.message });
      return 0;
    }
  }

  private async computeDailyTradeStats(
    masterExecutionVaultId: string,
    todayUtc: Date,
    solPriceUsd: number,
  ): Promise<DailyTradeStats> {
    try {
      const todayTrades = await prisma.trade.findMany({
        where: {
          masterExecutionVaultId,
          vaultType: "MASTER",
          status: "CONFIRMED",
          executedAt: { gte: todayUtc },
        },
        select: {
          amountInDecimal: true,
          amountOutDecimal: true,
          amountInRaw: true,
        },
      });

      let dailyWinningTrades = 0;
      let dailyVolSol = 0;
      let dailyFeesLamports = 0n;

      for (const trade of todayTrades) {
        const inDec = parseFloat(trade.amountInDecimal.toString());
        const outDec = parseFloat((trade.amountOutDecimal ?? 0).toString());
        if (outDec > inDec) dailyWinningTrades++;
        dailyVolSol += inDec;
        dailyFeesLamports += BigInt(trade.amountInRaw ?? 0n);
      }

      return {
        dailyTrades: todayTrades.length,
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

  private computeDaysActive(vaultCreatedAt: Date): number {
    return Math.floor((Date.now() - vaultCreatedAt.getTime()) / (24 * 60 * 60 * 1_000));
  }

  // ── Private: Database writes

  private async writeDailySnapShot(params: {
    masterExecutionVaultId: string;
    today: Date;
    metrics: VaultMetrics;
    dailyStats: DailyTradeStats;
    tierAtSnapshot: number;
    totalRealizedProfit: bigint; // ← NEW: from vault, in micro-USD
  }): Promise<void> {
    const {
      masterExecutionVaultId,
      today,
      metrics,
      dailyStats,
      tierAtSnapshot,
      totalRealizedProfit,
    } = params;

    // Convert micro-USD BigInt → USD Decimal for storage
    const cumulativeRealizedProfitUsd = new Decimal(
      (Number(totalRealizedProfit) / 1_000_000).toFixed(2),
    );

    const data = {
      masterExecutionVaultId,
      snapshotDate: today,
      dailyVolumeUsd: new Decimal(dailyStats.dailyVolumeUsd.toFixed(2)),
      dailyTrades: dailyStats.dailyTrades,
      dailyWinningTrades: dailyStats.dailyWinningTrades,
      dailyFeesEarnedRaw: dailyStats.dailyFeesEarnedRaw,
      rolling30dVolumeUsd: new Decimal(metrics.rolling30dVolumeUsd.toFixed(2)),
      rolling30dAumUsd: new Decimal(metrics.rollingAumUsd.toFixed(2)),
      totalTradesLifetime: 0,
      winRateBps: metrics.winRateBps,
      maxDrawdownBps: metrics.maxDrawdownBps,
      copierCount: metrics.copierCount,
      copierRetentionBps: metrics.copierRetentionBps,
      tierAtSnapshot,
      cumulativeRealizedProfitUsd, // ← NEW
    };

    await prisma.performanceSnapshot.upsert({
      where: {
        vault_snapshot_date: {
          masterExecutionVaultId,
          snapshotDate: today,
        },
      },
      create: data,
      update: {
        dailyVolumeUsd: data.dailyVolumeUsd,
        dailyTrades: data.dailyTrades,
        dailyWinningTrades: data.dailyWinningTrades,
        dailyFeesEarnedRaw: data.dailyFeesEarnedRaw,
        rolling30dVolumeUsd: data.rolling30dVolumeUsd,
        rolling30dAumUsd: data.rolling30dAumUsd,
        winRateBps: data.winRateBps,
        maxDrawdownBps: data.maxDrawdownBps,
        copierCount: data.copierCount,
        copierRetentionBps: data.copierRetentionBps,
        tierAtSnapshot: data.tierAtSnapshot,
        cumulativeRealizedProfitUsd: data.cumulativeRealizedProfitUsd, // ← NEW
      },
    });
  }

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

  // ── Public: Oracle

  public async fetchSolPrice(): Promise<number> {
    try {
      const { microUsd } = await fetchPythPrice(SOL_FEED_ID);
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

  // ── Private: Date helpers

  private todayUtcMidnight(): Date {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    return d;
  }

  private daysAgoUtcMidnight(days: number): Date {
    const d = this.todayUtcMidnight();
    d.setUTCDate(d.getUTCDate() - days);
    return d;
  }

  // ── Public: Stats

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
