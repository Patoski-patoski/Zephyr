/**
 * MasterVaultService manages the lifecycle and synchronization of
 * master execution vaults.
 * It bridges on-chain vault state with the database and exposes helper
 * methods for querying and statistics updates.
 */
declare class MasterVaultService {
    /**
     * Fetches the on-chain state of a master vault and updates the local database.
     * It keeps a single master vault record aligned with its current
     * on-chain representation or marks it inactive if missing.
     *
     * @param vaultPda The Program Derived Address of the master vault.
     * @returns The updated master vault from the database.
     */
    syncMasterVaultFromChain(vaultPda: string): Promise<{
        id: string;
        vaultPda: string;
        masterWallet: string;
        programId: string;
        bump: number;
        successFeeBps: number;
        volumeFeeBps: number;
        totalDeposits: bigint;
        totalVolume: bigint;
        totalFeesEarned: bigint;
        totalTrades: number;
        isPaused: boolean;
        positionCounter: bigint;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        verifiedFlags: number;
        currentTier: number;
        pendingDowngradeTier: number;
        tierConfirmedSlot: bigint;
        rollingVolumeUsd: import("@prisma/client-runtime-utils").Decimal;
        rollingAumUsd: import("@prisma/client-runtime-utils").Decimal;
        daysActive: number;
        winRateBps: number;
        maxDrawdownBps: number;
        copierRetentionBps: number;
        createdAt: Date;
        updatedAt: Date;
    }>;
    /**
     * Create or update Master Execution Vault for a master trader.
     * It derives the vault PDA, ensures the owning user exists, and
     * upserts the corresponding vault record.
     */
    createOrUpdateMasterVault(masterWallet: string, programId?: string): Promise<{
        user: {
            id: string;
            walletAddress: string;
            displayName: string;
            isMaster: boolean;
        };
    } & {
        id: string;
        vaultPda: string;
        masterWallet: string;
        programId: string;
        bump: number;
        successFeeBps: number;
        volumeFeeBps: number;
        totalDeposits: bigint;
        totalVolume: bigint;
        totalFeesEarned: bigint;
        totalTrades: number;
        isPaused: boolean;
        positionCounter: bigint;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        verifiedFlags: number;
        currentTier: number;
        pendingDowngradeTier: number;
        tierConfirmedSlot: bigint;
        rollingVolumeUsd: import("@prisma/client-runtime-utils").Decimal;
        rollingAumUsd: import("@prisma/client-runtime-utils").Decimal;
        daysActive: number;
        winRateBps: number;
        maxDrawdownBps: number;
        copierRetentionBps: number;
        createdAt: Date;
        updatedAt: Date;
    }>;
    /**
     * Get a master vault associated with a specific master wallet.
     * This is a convenience helper around the master vault
     * repository for wallet-based lookup.
     */
    getMasterVaultByWallet(masterWallet: string): Promise<{
        id: string;
        vaultPda: string;
        masterWallet: string;
        programId: string;
        bump: number;
        successFeeBps: number;
        volumeFeeBps: number;
        totalDeposits: bigint;
        totalVolume: bigint;
        totalFeesEarned: bigint;
        totalTrades: number;
        isPaused: boolean;
        positionCounter: bigint;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        verifiedFlags: number;
        currentTier: number;
        pendingDowngradeTier: number;
        tierConfirmedSlot: bigint;
        rollingVolumeUsd: import("@prisma/client-runtime-utils").Decimal;
        rollingAumUsd: import("@prisma/client-runtime-utils").Decimal;
        daysActive: number;
        winRateBps: number;
        maxDrawdownBps: number;
        copierRetentionBps: number;
        createdAt: Date;
        updatedAt: Date;
    }>;
    /**
     * Get a master vault by its vault PDA.
     * This wraps the repository lookup for callers that work directly
     * with PDAs.
     */
    getMasterVaultByPDA(vaultPda: string): Promise<{
        id: string;
        vaultPda: string;
        masterWallet: string;
        programId: string;
        bump: number;
        successFeeBps: number;
        volumeFeeBps: number;
        totalDeposits: bigint;
        totalVolume: bigint;
        totalFeesEarned: bigint;
        totalTrades: number;
        isPaused: boolean;
        positionCounter: bigint;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        verifiedFlags: number;
        currentTier: number;
        pendingDowngradeTier: number;
        tierConfirmedSlot: bigint;
        rollingVolumeUsd: import("@prisma/client-runtime-utils").Decimal;
        rollingAumUsd: import("@prisma/client-runtime-utils").Decimal;
        daysActive: number;
        winRateBps: number;
        maxDrawdownBps: number;
        copierRetentionBps: number;
        createdAt: Date;
        updatedAt: Date;
    }>;
    /**
     * Get all active master vaults enriched with user and copier count
     * information. This is typically used to power leaderboards or
     * discovery views ordered by total trading volume.
     */
    getAllActiveMasterVaults(): Promise<({
        user: {
            walletAddress: string;
            displayName: string;
            avatar: string;
            isVerified: boolean;
        };
        _count: {
            copierVaults: number;
        };
    } & {
        id: string;
        vaultPda: string;
        masterWallet: string;
        programId: string;
        bump: number;
        successFeeBps: number;
        volumeFeeBps: number;
        totalDeposits: bigint;
        totalVolume: bigint;
        totalFeesEarned: bigint;
        totalTrades: number;
        isPaused: boolean;
        positionCounter: bigint;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        verifiedFlags: number;
        currentTier: number;
        pendingDowngradeTier: number;
        tierConfirmedSlot: bigint;
        rollingVolumeUsd: import("@prisma/client-runtime-utils").Decimal;
        rollingAumUsd: import("@prisma/client-runtime-utils").Decimal;
        daysActive: number;
        winRateBps: number;
        maxDrawdownBps: number;
        copierRetentionBps: number;
        createdAt: Date;
        updatedAt: Date;
    })[]>;
    /**
     * Incrementally update trading statistics for a master vault.
     * It tracks cumulative volume, fees, trade count, and the timestamp
     * of the most recent trade.
     */
    updateMasterVaultStats(masterVaultPda: string, tradeVolume: number, feeAmount: number): Promise<{
        id: string;
        vaultPda: string;
        masterWallet: string;
        programId: string;
        bump: number;
        successFeeBps: number;
        volumeFeeBps: number;
        totalDeposits: bigint;
        totalVolume: bigint;
        totalFeesEarned: bigint;
        totalTrades: number;
        isPaused: boolean;
        positionCounter: bigint;
        totalRealizedProfit: bigint;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: bigint;
        verifiedFlags: number;
        currentTier: number;
        pendingDowngradeTier: number;
        tierConfirmedSlot: bigint;
        rollingVolumeUsd: import("@prisma/client-runtime-utils").Decimal;
        rollingAumUsd: import("@prisma/client-runtime-utils").Decimal;
        daysActive: number;
        winRateBps: number;
        maxDrawdownBps: number;
        copierRetentionBps: number;
        createdAt: Date;
        updatedAt: Date;
    }>;
    /**
     * Derive the PDA for a master execution vault given a master wallet
     * and program id. It uses a deterministic seed so the same inputs
     * always produce the same vault address.
     */
    private deriveMasterVaultPDA;
    /**
     * Ensure there is a user record for the given wallet address.
     * It creates a minimal user with a generated display name when none is found.
     */
    private ensureUserExists;
}
export declare const masterVaultService: MasterVaultService;
export {};
