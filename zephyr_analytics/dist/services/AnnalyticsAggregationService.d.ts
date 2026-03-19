declare class AnalyticsAggregationService {
    private isRunning;
    private pollTimer;
    private cachedSolPriceUsd;
    start(): void;
    stop(): void;
    /**
     * Aggregate every active master vault.
     * Called by the daily cron and exposed for health/debug routes.
     */
    runDailyAggregation(): Promise<void>;
    /**
     * Aggregate a single vault by its database id.
     * Exposed for on-demand calls from the tier API endpoint so callers can
     * force a metric refresh before reading tier state.
     */
    runForVault(masterExecutionVaultId: string): Promise<void>;
    private aggregateVault;
    /***
     * Win rate across all-time confirmed master trades.
     * "Winning" = amountOut > amountIn (the swap returned more than it cost).
     * Uses raw SQL because Prisma doesn't support column-to-column comparisons.
     *
     * Returns basis points: 10_000 = 100%.
     */
    private computerWinRate;
    /**
     * 30-day rolling volume in USD
     * amountInDecimal is stored in SOL (already divided by 1e9 at event-handler time)
     * Multiply by the cached SOL/USD oracle price to get USD.
     */
    private computeRollingVolume;
    /**
     * Current AUM in USD.
     * AUM = total balance accross all non-paused copier vaults following this master.
     * Balance is stored in lamports (u64), so divide by 1e9 to get SOL,
     * then multiply by the cached SOL/USD oracle price to get USD.
     */
    private computeRollingAum;
    /**
     * Maximum peak-to-through drawdown across all historical snapshots.
     * Algotithm: walk snapshots in chronological order, track running peak,
     * compute through relative to that peak, keep the worst(highest) value.
     *
     * First run (no snapshot yet): returns 0 so the vaul can still qualify.
     *
     * Returns basis point: 10_000 = 100% drawdown
     */
    computeMaxDrawdown(masterExecutionVaultId: string): Promise<number>;
    /**
     * Copier retention in basis points.
     * Measures what fraction of all copiers who ever followed this master
     * are still actively copying (not paused, copyActive = true).
     *
     * If no copiers have ever joined: returns 0 (treated as no data).
     * If all remaining copiers are active: returns 10_000.
     */
    private computeCopierRetention;
    /**
     * Current active copier count (not paused, copyActive = true).
     * Stored in the snapshot for leaderboard disply.
     */
    private countActiveCopiers;
    /**
     * Stats for the current calender day - written into the snapshot row.
     * "Today" starts at UTC midnight so comparisons are deterministically
     * regardless of when in the day the cron fires.
     */
    private computeDailyTradeStats;
    /**
     * Number of whole calender days since the vault was created on-chain.
     * Used directly as Tradeparams.days_active in call_trade.
     */
    private computeDaysActive;
    /**
     * Upsert today's PerformanceSnapshot.
     * Safe to call multiple times a day - Second call overwrites with latest figures
     */
    private writeDailySnapShot;
    /**
     * Overwrite the six rolling metric columns on MasterExecutionVault.
     * These are the value the backend passes verbatim into call_trade as TradeParams.
     */
    private updateVaultMetrics;
    /**
     * Fetch SOL/USD price from Pyth via Hermes REST API.
     * On failure: returns the last cached price (Or 0 on first-ever failure).
     * Callers should treat 0 as "oracle unavailable" and log a warning.
     */
    fetchSolPrice(): Promise<number>;
    /** UTC midnight of today — used as the upsert key for PerformanceSnapshot. */
    private todayUtcMidnight;
    /** UTC midnight N days ago — used as the lower bound for rolling windows. */
    private daysAgoUtcMidnight;
    getStats(): Promise<{
        isRunning: boolean;
        cachedSolPriceUsd: number;
        totalVaultsTracked: number;
        snapshotsToday: number;
    }>;
}
export declare const analyticsAggregationService: AnalyticsAggregationService;
export {};
