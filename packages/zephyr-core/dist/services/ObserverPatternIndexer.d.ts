/**
 * ObserverPatternIndexer handles the copy trading observer pattern.
 * Listens for TradeExecutedEvent and triggers mirror_trade for copiers.
 */
declare class ObserverPatternIndexer {
    private connection;
    private program;
    private isRunning;
    private executorKeypair;
    private eventListenerId;
    constructor();
    /**
     * Start listening for TradeExecutedEvent
     */
    start(): Promise<void>;
    /**
     * Handle TradeExecutedEvent and trigger mirror trades
     */
    private handleTradeExecuted;
    /**
     * Find active copiers for a master vault
     */
    private findActiveCopiers;
    /**
     * Trigger mirror trades for all copiers
     */
    private triggerMirrorTrades;
    /**
     * Execute mirror trade for single copier
     */
    private executeMirrorTrade;
    /**
     * Check if copier should mirror trade
     */
    private shouldMirrorTrade;
    /**
     * Record mirror trade in database
     */
    private recordMirrorTrade;
    private sleep;
    stop(): Promise<void>;
    getStats(): Promise<{
        isRunning: boolean;
        totalCopiers: number;
        activeCopiers: number;
        totalMasters: number;
        mirrorTrades: number;
    }>;
}
declare let observerPatternIndexer: ObserverPatternIndexer | null;
export declare function initializeObserverPatternIndexer(): ObserverPatternIndexer;
export { observerPatternIndexer };
