import { Decimal } from "@prisma/client/runtime/client";
/**
 * CopierVaultService manages copier vault lifecycles and synchronizes them
 * with on-chain state. It coordinates creation, lookup, statistics updates,
 * and user linkage for copier vaults.
 */
declare class CopierVaultService {
    /**
     * Fetches the on-chain state of a copier vault and updates the local database.
     * It keeps a copier vault record aligned with its on-chain account or
     * deactivates it when missing.
     */
    syncCopierVaultFromChain(vaultPda: string): Promise<{
        id: string;
        vaultPda: string;
        programId: string;
        bump: number;
        totalTrades: number;
        isPaused: boolean;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        createdAt: Date;
        updatedAt: Date;
        copierWallet: string;
        customName: string | null;
        masterExecutionVaultId: string;
        masterExecutionVaultPda: string;
        balance: bigint;
        peakBalance: bigint;
        totalDeposited: bigint;
        maxLossPct: number;
        maxTradeSizePct: number;
        maxDrawdownPct: number;
        winningTrades: number;
        feesOwed: bigint;
        allocationPercentage: number;
        copyCount: number;
        copyRatio: Decimal;
        copyActive: boolean;
        allowReentryAfterFullExit: boolean;
        lastSyncedPositionId: bigint;
        dailyLossLimitBps: number;
        stopLossTriggerBps: number;
        stopLossSellBps: number;
        stopLossTriggered: boolean;
        dailyLossStartBalance: bigint;
        lastDayReset: bigint;
    }>;
    /**
     * Create Copier Vault linked to a Master Execution Vault.
     * It validates the master/copier relationship, derives the PDA,
     * and persists a new pending copier vault.
     */
    createCopierVault(copierWallet: string, masterWallet: string, riskParams: {
        maxLossPct: number;
        maxTradeSizePct: number;
        maxDrawdownPct: number;
    }, customName?: string): Promise<{
        id: string;
        vaultPda: string;
        programId: string;
        bump: number;
        totalTrades: number;
        isPaused: boolean;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        createdAt: Date;
        updatedAt: Date;
        copierWallet: string;
        customName: string | null;
        masterExecutionVaultId: string;
        masterExecutionVaultPda: string;
        balance: bigint;
        peakBalance: bigint;
        totalDeposited: bigint;
        maxLossPct: number;
        maxTradeSizePct: number;
        maxDrawdownPct: number;
        winningTrades: number;
        feesOwed: bigint;
        allocationPercentage: number;
        copyCount: number;
        copyRatio: Decimal;
        copyActive: boolean;
        allowReentryAfterFullExit: boolean;
        lastSyncedPositionId: bigint;
        dailyLossLimitBps: number;
        stopLossTriggerBps: number;
        stopLossSellBps: number;
        stopLossTriggered: boolean;
        dailyLossStartBalance: bigint;
        lastDayReset: bigint;
    }>;
    /**
     * Get a copier vault using its vault PDA.
     * This is a simple repository-backed lookup by on-chain identifier.
     */
    getCopierVaultByPDA(vaultPda: string): Promise<{
        id: string;
        vaultPda: string;
        programId: string;
        bump: number;
        totalTrades: number;
        isPaused: boolean;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        createdAt: Date;
        updatedAt: Date;
        copierWallet: string;
        customName: string | null;
        masterExecutionVaultId: string;
        masterExecutionVaultPda: string;
        balance: bigint;
        peakBalance: bigint;
        totalDeposited: bigint;
        maxLossPct: number;
        maxTradeSizePct: number;
        maxDrawdownPct: number;
        winningTrades: number;
        feesOwed: bigint;
        allocationPercentage: number;
        copyCount: number;
        copyRatio: Decimal;
        copyActive: boolean;
        allowReentryAfterFullExit: boolean;
        lastSyncedPositionId: bigint;
        dailyLossLimitBps: number;
        stopLossTriggerBps: number;
        stopLossSellBps: number;
        stopLossTriggered: boolean;
        dailyLossStartBalance: bigint;
        lastDayReset: bigint;
    }>;
    /**
     * Get all copier vaults that follow a given master wallet.
     * It resolves the master vault first and then returns all linked copier vaults.
     */
    getCopierVaultsForMaster(masterWallet: string): Promise<{
        id: string;
        vaultPda: string;
        programId: string;
        bump: number;
        totalTrades: number;
        isPaused: boolean;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        createdAt: Date;
        updatedAt: Date;
        copierWallet: string;
        customName: string | null;
        masterExecutionVaultId: string;
        masterExecutionVaultPda: string;
        balance: bigint;
        peakBalance: bigint;
        totalDeposited: bigint;
        maxLossPct: number;
        maxTradeSizePct: number;
        maxDrawdownPct: number;
        winningTrades: number;
        feesOwed: bigint;
        allocationPercentage: number;
        copyCount: number;
        copyRatio: Decimal;
        copyActive: boolean;
        allowReentryAfterFullExit: boolean;
        lastSyncedPositionId: bigint;
        dailyLossLimitBps: number;
        stopLossTriggerBps: number;
        stopLossSellBps: number;
        stopLossTriggered: boolean;
        dailyLossStartBalance: bigint;
        lastDayReset: bigint;
    }[]>;
    /**
     * Get all copier vaults owned by a specific copier wallet.
     * This is useful for displaying or managing all strategies a copier is following.
     */
    getCopierVaultsForCopier(copierWallet: string): Promise<{
        id: string;
        vaultPda: string;
        programId: string;
        bump: number;
        totalTrades: number;
        isPaused: boolean;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        createdAt: Date;
        updatedAt: Date;
        copierWallet: string;
        customName: string | null;
        masterExecutionVaultId: string;
        masterExecutionVaultPda: string;
        balance: bigint;
        peakBalance: bigint;
        totalDeposited: bigint;
        maxLossPct: number;
        maxTradeSizePct: number;
        maxDrawdownPct: number;
        winningTrades: number;
        feesOwed: bigint;
        allocationPercentage: number;
        copyCount: number;
        copyRatio: Decimal;
        copyActive: boolean;
        allowReentryAfterFullExit: boolean;
        lastSyncedPositionId: bigint;
        dailyLossLimitBps: number;
        stopLossTriggerBps: number;
        stopLossSellBps: number;
        stopLossTriggered: boolean;
        dailyLossStartBalance: bigint;
        lastDayReset: bigint;
    }[]>;
    /**
     * Update aggregated statistics for a copier vault after a trade.
     * It adjusts PnL, trade counts, win rate, and last trade time based
     * on the latest trade outcome.
     */
    updateCopierVaultStats(copierVaultPda: string, realizedProfit: number, isWinningTrade: boolean): Promise<{
        id: string;
        vaultPda: string;
        programId: string;
        bump: number;
        totalTrades: number;
        isPaused: boolean;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        createdAt: Date;
        updatedAt: Date;
        copierWallet: string;
        customName: string | null;
        masterExecutionVaultId: string;
        masterExecutionVaultPda: string;
        balance: bigint;
        peakBalance: bigint;
        totalDeposited: bigint;
        maxLossPct: number;
        maxTradeSizePct: number;
        maxDrawdownPct: number;
        winningTrades: number;
        feesOwed: bigint;
        allocationPercentage: number;
        copyCount: number;
        copyRatio: Decimal;
        copyActive: boolean;
        allowReentryAfterFullExit: boolean;
        lastSyncedPositionId: bigint;
        dailyLossLimitBps: number;
        stopLossTriggerBps: number;
        stopLossSellBps: number;
        stopLossTriggered: boolean;
        dailyLossStartBalance: bigint;
        lastDayReset: bigint;
    }>;
    /**
     * Update risk parameters for a copier vault.
     * This is typically called after the on-chain instruction has been confirmed.
     */
    updateRiskParams(vaultPda: string, params: {
        maxLossPct?: number;
        maxTradeSizePct?: number;
        maxDrawdownPct?: number;
        stopLossTriggerBps?: number;
        stopLossSellBps?: number;
        dailyLossLimitBps?: number;
    }): Promise<{
        id: string;
        vaultPda: string;
        programId: string;
        bump: number;
        totalTrades: number;
        isPaused: boolean;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        createdAt: Date;
        updatedAt: Date;
        copierWallet: string;
        customName: string | null;
        masterExecutionVaultId: string;
        masterExecutionVaultPda: string;
        balance: bigint;
        peakBalance: bigint;
        totalDeposited: bigint;
        maxLossPct: number;
        maxTradeSizePct: number;
        maxDrawdownPct: number;
        winningTrades: number;
        feesOwed: bigint;
        allocationPercentage: number;
        copyCount: number;
        copyRatio: Decimal;
        copyActive: boolean;
        allowReentryAfterFullExit: boolean;
        lastSyncedPositionId: bigint;
        dailyLossLimitBps: number;
        stopLossTriggerBps: number;
        stopLossSellBps: number;
        stopLossTriggered: boolean;
        dailyLossStartBalance: bigint;
        lastDayReset: bigint;
    }>;
    /**
     * Ensure there is a user record for the copier wallet.
     * It creates a simple user profile when one does not exist yet.
     */
    private ensureUserExists;
}
export declare const copierVaultService: CopierVaultService;
export {};
