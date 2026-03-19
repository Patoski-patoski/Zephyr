"use strict";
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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.analyticsAggregationService = void 0;
const client_1 = require("@prisma/client/runtime/client");
const db_1 = require("@zephyr/db");
const orcale_1 = require("../utils/orcale");
const logger_1 = __importDefault(require("../config/logger"));
const log = logger_1.default.child({ module: "AnalyticsAggregationService" });
const POLL_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const ROLLING_DAYS = 30; // 30 days
const BPS_MULTIPLIER = 10000; // 1% = 10000 bps
// Pyth SOL/USD feed (devnet + mainnet share the same feed ID)
const SOL_FEED_ID = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
// interface FeeSumRaw {
//   fees: string | null;
// }
class AnalyticsAggregationService {
    constructor() {
        this.isRunning = false;
        this.pollTimer = null;
        // Cached SOL price for the current run cycle so every vault uses
        // the same price and we don't hammer Pyth with one request per vault.
        this.cachedSolPriceUsd = 0;
    }
    start() {
        if (this.isRunning) {
            log.warn("AnalyticsAggregationService already running");
            return;
        }
        this.isRunning = true;
        log.info(`📊 AnalyticsAggregationService starting (poll every ${POLL_INTERVAL_MS / 3600000}h)`);
        // Run once immediately so the first batch isn't deffered 24 hours
        this.runDailyAggregation().catch((err) => log.error("Initial analytics aggregation failed", { message: err.message }));
        this.pollTimer = setInterval(() => {
            this.runDailyAggregation().catch((err) => log.error("Scheduled analytics aggregation failed", { message: err.message }));
        }, POLL_INTERVAL_MS);
    }
    stop() {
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
    async runDailyAggregation() {
        if (!this.isRunning)
            return;
        log.info("🔄 Starting daily analytics aggregation run…");
        const started = Date.now();
        // Fetch oracle price once - reused across all vaults this cycle
        this.cachedSolPriceUsd = await this.fetchSolPrice();
        log.info("Oracle price fetched", { solPriceUsd: this.cachedSolPriceUsd });
        const vaults = await db_1.prisma.masterExecutionVault.findMany({
            where: { isPaused: false },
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
        log.info(`Found ${vaults.length} active master vault(s) to aggregate`);
        let succeeded = 0;
        let failed = 0;
        for (const vault of vaults) {
            try {
                await this.aggregateVault(vault);
                succeeded++;
            }
            catch (err) {
                failed++;
                log.error("Failed to aggregate vault", {
                    vaultPda: vault.vaultPda,
                    message: err.message,
                });
            }
        }
        const elapsed = Date.now() - started;
        log.info(`✅ Aggregation run complete in ${elapsed}ms — ${succeeded} succeeded, ${failed} failed`);
    }
    /**
     * Aggregate a single vault by its database id.
     * Exposed for on-demand calls from the tier API endpoint so callers can
     * force a metric refresh before reading tier state.
     */
    async runForVault(masterExecutionVaultId) {
        const vault = await db_1.prisma.masterExecutionVault.findUnique({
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
        // Use cached price if avaialable (called during a cron cycle), else fetch fresh
        if (this.cachedSolPriceUsd === 0) {
            this.cachedSolPriceUsd = await this.fetchSolPrice();
        }
        await this.aggregateVault(vault);
    }
    async aggregateVault(vault) {
        const today = this.todayUtcMidnight();
        const sinceDate = this.daysAgoUtcMidnight(ROLLING_DAYS);
        log.debug("Aggregating vault", { vaultPda: vault.vaultPda, today, sinceDate });
        const [winRateBps, rolling30dVolumeUsd, rollingAumUsd, maxDrawdownBps, copierRetentionBps, copierCount, dailyStats,] = await Promise.all([
            this.computerWinRate(vault.id),
            this.computeRollingVolume(vault.id, sinceDate, this.cachedSolPriceUsd),
            this.computeRollingAum(vault.id, this.cachedSolPriceUsd),
            this.computeMaxDrawdown(vault.id),
            this.computeCopierRetention(vault.id),
            this.countActiveCopiers(vault.id),
            this.computeDailyTradeStats(vault.id, today, this.cachedSolPriceUsd),
        ]);
        const daysActive = this.computeDaysActive(vault.createdAt);
        const metrics = {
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
                today,
                metrics,
                dailyStats,
                tierAtSnapshot: vault.currentTier,
            }),
            this.updateVaultMetrics(vault.id, metrics),
        ]);
        log.info("✅ Vault aggregated", { vaultPda: vault.vaultPda, tier: vault.currentTier });
    }
    // Metric Computations
    /***
     * Win rate across all-time confirmed master trades.
     * "Winning" = amountOut > amountIn (the swap returned more than it cost).
     * Uses raw SQL because Prisma doesn't support column-to-column comparisons.
     *
     * Returns basis points: 10_000 = 100%.
     */
    async computerWinRate(masterExecutionVaultId) {
        try {
            const rows = await db_1.prisma.$queryRaw `
        SELECT 
          COUNT(*) FILTER (WHERE amount_out_decimal > amount_in_decimal)::bigint AS winning,
          COUNT(*)::bigint AS total
          FROM trades
          WHERE master_execution_vault_id = ${masterExecutionVaultId}
          AND status = 'CONFIRMED'
          AND vault_type = 'MASTER'
          
      `;
            const row = rows[0];
            if (!row || row.total === 0n)
                return 0;
            return Math.round((Number(row.winning) / Number(row.total)) * BPS_MULTIPLIER);
        }
        catch (err) {
            log.warn("computeWinRate failed, returning 0", { message: err.message });
            return 0;
        }
    }
    /**
     * 30-day rolling volume in USD
     * amountInDecimal is stored in SOL (already divided by 1e9 at event-handler time)
     * Multiply by the cached SOL/USD oracle price to get USD.
     */
    async computeRollingVolume(masterExecutionVaultId, sinceDate, solPriceUsd) {
        try {
            const rows = await db_1.prisma.$queryRaw `
        SELECT SUM(amount_in_decimal)::text AS vol
        FROM trades
        WHERE master_execution_vault_id = ${masterExecutionVaultId}
        AND status = 'CONFIRMED'
        AND vault_type = 'MASTER'
        AND executed_at >= ${sinceDate}
      `;
            const volSol = parseFloat(rows[0]?.vol ?? "0") || 0;
            return parseFloat((volSol * solPriceUsd).toFixed(2));
        }
        catch (err) {
            log.warn("computeRollingVolume failed, returning 0", { message: err.message });
            return 0;
        }
    }
    /**
     * Current AUM in USD.
     * AUM = total balance accross all non-paused copier vaults following this master.
     * Balance is stored in lamports (u64), so divide by 1e9 to get SOL,
     * then multiply by the cached SOL/USD oracle price to get USD.
     */
    async computeRollingAum(masterExecutionVaultId, solPriceUsd) {
        try {
            const copierVaults = await db_1.prisma.copierVault.findMany({
                where: { masterExecutionVaultId, isPaused: false },
                select: { balance: true },
            });
            const totalLamports = copierVaults.reduce((sum, cv) => sum + BigInt(cv.balance), 0n);
            const aumSol = Number(totalLamports) / 1e9;
            return parseFloat((aumSol * solPriceUsd).toFixed(2));
        }
        catch (err) {
            log.warn("computeRollingAum failed, returning 0", { message: err.message });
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
    async computeMaxDrawdown(masterExecutionVaultId) {
        try {
            const snapshots = await db_1.prisma.performanceSnapshot.findMany({
                where: { masterExecutionVaultId },
                orderBy: { snapshotDate: "asc" },
                select: { rolling30dAumUsd: true },
            });
            if (snapshots.length < 2)
                return 0;
            let peak = 0;
            let maxDrawdownBps = 0;
            for (const snap of snapshots) {
                const aum = parseFloat(snap.rolling30dAumUsd.toString());
                if (aum > peak) {
                    peak = aum;
                }
                else if (peak > 0) {
                    const drawdownBps = Math.round(((peak - aum) / peak) * BPS_MULTIPLIER);
                    if (drawdownBps > maxDrawdownBps) {
                        maxDrawdownBps = drawdownBps;
                    }
                }
            }
            return maxDrawdownBps;
        }
        catch (err) {
            log.warn("computeMaxDrawdown failed, returning 0", { message: err.message });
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
    async computeCopierRetention(masterExecutionVaultId) {
        try {
            const [everJoined, stillActive] = await Promise.all([
                db_1.prisma.copierVault.count({
                    where: { masterExecutionVaultId },
                }),
                db_1.prisma.copierVault.count({
                    where: { masterExecutionVaultId, isPaused: false, copyActive: true },
                }),
            ]);
            if (everJoined === 0)
                return 0;
            return Math.round((stillActive / everJoined) * BPS_MULTIPLIER);
        }
        catch (err) {
            log.warn("computeCopierRetention failed, returning 0", { message: err.message });
            return 0;
        }
    }
    /**
     * Current active copier count (not paused, copyActive = true).
     * Stored in the snapshot for leaderboard disply.
     */
    async countActiveCopiers(masterExecutionVaultId) {
        try {
            return await db_1.prisma.copierVault.count({
                where: { masterExecutionVaultId, isPaused: false, copyActive: true },
            });
        }
        catch (err) {
            log.warn("countActiveCopiers failed, returning 0", { message: err.message });
            return 0;
        }
    }
    /**
     * Stats for the current calender day - written into the snapshot row.
     * "Today" starts at UTC midnight so comparisons are deterministically
     * regardless of when in the day the cron fires.
     */
    async computeDailyTradeStats(masterExecutionVaultId, todayUtc, solPriceUsd) {
        try {
            // fetch today's confirmed master trdes (minimal columns)
            const todayTrades = await db_1.prisma.trade.findMany({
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
                if (outDec > inDec)
                    dailyWinningTrades++;
                dailyVolSol += inDec;
                // Use amountInRaw (lamports) as a fee Proxy - in M4 this will be the
                // actual platform fee extracted from the FeeCollectedEvent.
                dailyFeesLamports += BigInt(trade.amountInRaw ?? 0n);
            }
            return {
                dailyTrades: todayTrades.length,
                dailyWinningTrades,
                dailyVolumeUsd: parseFloat((dailyVolSol * solPriceUsd).toFixed(2)),
                dailyFeesEarnedRaw: dailyFeesLamports,
            };
        }
        catch (err) {
            log.warn("computeDailyTradeStats failed, returning zeros", { message: err.message });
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
    computeDaysActive(vaultCreatedAt) {
        const msPerDay = 24 * 60 * 60 * 1000;
        return Math.floor((Date.now() - vaultCreatedAt.getTime()) / msPerDay);
    }
    // Database writes
    /**
     * Upsert today's PerformanceSnapshot.
     * Safe to call multiple times a day - Second call overwrites with latest figures
     */
    async writeDailySnapShot(params) {
        const { masterExecutionVaultId, today, metrics, dailyStats, tierAtSnapshot } = params;
        const data = {
            masterExecutionVaultId,
            snapshotDate: today,
            dailyVolumeUsd: new client_1.Decimal(dailyStats.dailyVolumeUsd.toFixed(2)),
            dailyTrades: dailyStats.dailyTrades,
            dailyWinningTrades: dailyStats.dailyWinningTrades,
            dailyFeesEarnedRaw: dailyStats.dailyFeesEarnedRaw,
            rolling30dVolumeUsd: new client_1.Decimal(metrics.rolling30dVolumeUsd.toFixed(2)),
            rolling30dAumUsd: new client_1.Decimal(metrics.rollingAumUsd.toFixed(2)),
            totalTradesLifetime: 0, // filled from vault.totalTrades in extended version
            winRateBps: metrics.winRateBps,
            maxDrawdownBps: metrics.maxDrawdownBps,
            copierCount: metrics.copierCount,
            copierRetentionBps: metrics.copierRetentionBps,
            tierAtSnapshot,
        };
        await db_1.prisma.performanceSnapshot.upsert({
            where: {
                vault_snapshot_date: {
                    masterExecutionVaultId,
                    snapshotDate: today,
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
                winRateBps: data.winRateBps,
                maxDrawdownBps: data.maxDrawdownBps,
                copierCount: data.copierCount,
                copierRetentionBps: data.copierRetentionBps,
                tierAtSnapshot: data.tierAtSnapshot,
            },
        });
    }
    /**
     * Overwrite the six rolling metric columns on MasterExecutionVault.
     * These are the value the backend passes verbatim into call_trade as TradeParams.
     */
    async updateVaultMetrics(masterExecutionVaultId, metrics) {
        await db_1.prisma.masterExecutionVault.update({
            where: { id: masterExecutionVaultId },
            data: {
                daysActive: metrics.daysActive,
                rollingVolumeUsd: new client_1.Decimal(metrics.rolling30dVolumeUsd.toFixed(2)),
                rollingAumUsd: new client_1.Decimal(metrics.rollingAumUsd.toFixed(2)),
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
    async fetchSolPrice() {
        try {
            const { microUsd } = await (0, orcale_1.fetchPythPrice)(SOL_FEED_ID);
            // microUsd: 1_000_000 = $1.00 -> divide by 1e6 to get dollars
            const priceUsd = Number(microUsd) / 1000000;
            this.cachedSolPriceUsd = priceUsd;
            return priceUsd;
        }
        catch (err) {
            log.warn("Failed to fetch SOL price from Pyth, using cached value", {
                cached: this.cachedSolPriceUsd,
                message: err.message,
            });
            return this.cachedSolPriceUsd;
        }
    }
    // ── Date helpers ───────────────────────────────────────────────────────────
    /** UTC midnight of today — used as the upsert key for PerformanceSnapshot. */
    todayUtcMidnight() {
        const d = new Date();
        d.setUTCHours(0, 0, 0, 0);
        return d;
    }
    /** UTC midnight N days ago — used as the lower bound for rolling windows. */
    daysAgoUtcMidnight(days) {
        const d = this.todayUtcMidnight();
        d.setUTCDate(d.getUTCDate() - days);
        return d;
    }
    // ── Stats ──────────────────────────────────────────────────────────────────
    async getStats() {
        try {
            const today = this.todayUtcMidnight();
            const [totalVaultsTracked, snapshotsToday] = await Promise.all([
                db_1.prisma.masterExecutionVault.count({ where: { isPaused: false } }),
                db_1.prisma.performanceSnapshot.count({ where: { snapshotDate: today } }),
            ]);
            return {
                isRunning: this.isRunning,
                cachedSolPriceUsd: this.cachedSolPriceUsd,
                totalVaultsTracked,
                snapshotsToday,
            };
        }
        catch (err) {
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
exports.analyticsAggregationService = new AnalyticsAggregationService();
