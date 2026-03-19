import { PublicKey } from "@solana/web3.js";
import { TierChangeType } from "@zephyr/db";
export declare const TIER_LABELS: Record<number, string>;
export declare const VERIFIED_FLAGS: {
    readonly IDENTITY_VERIFIED: 1;
    readonly RISK_ADJ_RETURN_POSITIVE: 2;
    readonly COPIER_PNL_NET_POSITIVE: 4;
    readonly GOVERNANCE_APPROVED: 8;
};
export interface RecordTierChangeParams {
    masterExecutionVaultId: string;
    fromTier: number;
    toTier: number;
    changeType: TierChangeType;
    confirmedSlot: bigint;
    txSignature?: string;
    actorWallet?: string;
    criteriaSnapshot?: Record<string, unknown>;
}
interface SetVerifiedFlagsParams {
    adminWallet: string;
    masterVaultPda: string;
    newFlags: number;
}
interface ApproveTierDowngradeParams {
    adminWallet: string;
    masterVaultPda: string;
    reject: boolean;
}
declare class TierService {
    /**
     * Full tier state for a master vault, looked up by the master's wallet
     * address. Enriches the raw DB fields with human-readable labels and a
     * decoded verified_flags breakdown so the frontend never has to do
     * bitmask arithmetic.
     */
    getTierState(masterWallet: string): Promise<{
        vaultPda: string;
        masterWallet: string;
        currentTier: number;
        currentTierLabel: string;
        pendingDowngradeTier: number;
        pendingDowngradeTierLabel: string;
        hasPendingDowngrade: boolean;
        tierConfirmedSlot: string;
        verifiedFlags: number;
        verifiedFlagsDecoded: {
            identityVerified: boolean;
            riskAdjReturnPositive: boolean;
            copierPnlNetPositive: boolean;
            governanceApproved: boolean;
        };
        metrics: {
            daysActive: number;
            winRateBps: number;
            winRatePct: string;
            rollingVolumeUsd: string;
            rollingAumUsd: string;
            maxDrawdownBps: number;
            maxDrawdownPct: string;
            copierRetentionBps: number;
            copierRetentionPct: string;
            activeCopiers: number;
        };
        isPaused: boolean;
        totalTrades: number;
        createdAt: Date;
    }>;
    /**
     * Ordered tier-change audit log for a vault, newest first.
     * `limit` is capped at 100 to mirror the paginationSchema convention.
     */
    getTierHistory(masterExecutionVaultId: string, limit?: number): Promise<{
        id: string;
        createdAt: Date;
        fromTier: number;
        toTier: number;
        changeType: TierChangeType;
        confirmedSlot: bigint;
        txSignature: string;
        actorWallet: string;
        criteriaSnapshot: import("@prisma/client/runtime/client").JsonValue;
    }[]>;
    /**
     * Last `days` daily snapshots for a vault, newest first.
     * Capped at 365 to avoid runaway queries.
     */
    getPerformanceSnapshots(masterExecutionVaultId: string, days?: number): Promise<{
        id: string;
        winRateBps: number;
        maxDrawdownBps: number;
        copierRetentionBps: number;
        createdAt: Date;
        rolling30dVolumeUsd: import("@prisma/client-runtime-utils").Decimal;
        copierCount: number;
        snapshotDate: Date;
        dailyVolumeUsd: import("@prisma/client-runtime-utils").Decimal;
        dailyTrades: number;
        dailyWinningTrades: number;
        dailyFeesEarnedRaw: bigint;
        rolling30dAumUsd: import("@prisma/client-runtime-utils").Decimal;
        tierAtSnapshot: number;
    }[]>;
    /**
     * Fetch and normalise the TierConfig PDA from the smart contract.
     * Mirrors the shape of RiskService.getProtocolRiskConfig().
     *
     * Returns a human-readable array of 5 tier objects plus the raw
     * per-tier arrays for callers that need programmatic access.
     *
     * Throws BadRequestError if the PDA has not been initialised yet
     * (mirrors RiskService behaviour for RiskConfig).
     */
    getProtocolTierConfig(): Promise<{
        authority: any;
        admin: any;
        tierConfigPda: string;
        tiers: {
            tierIndex: number;
            label: string;
            minVolumeUsd: any;
            minAumUsd: any;
            maxDrawdownBps: any;
            maxDrawdownPct: string;
            minTrackRecordDays: any;
            minCopiers: any;
            requiredFlags: any;
            traderFeeBps: any;
            platformFeeBps: number;
            traderFeePct: string;
        }[];
    }>;
    /**
     * Append-only write called by the indexer when it catches:
     *   TierUpgradedEvent, TierDowngradeStagedEvent,
     *   TierDowngradeApprovedEvent, TierDowngradeRejectedEvent,
     *   VerifiedFlagsChangedEvent (when flags change triggers a tier move).
     *
     * Also updates the mirror columns on MasterExecutionVault so the DB
     * stays consistent with the chain without waiting for the next sync.
     */
    recordTierChange(params: RecordTierChangeParams): Promise<void>;
    /**
     * Build an unsigned set_verified_flags transaction.
     * Admin signs client-side (same pattern as RiskService.buildUpdateRiskParamsTx).
     *
     * newFlags is a 4-bit bitmask — see VERIFIED_FLAGS constants above.
     */
    buildSetVerifiedFlagsTx(params: SetVerifiedFlagsParams): Promise<string>;
    /**
     * Build an unsigned approve_tier_downgrade transaction.
     * `reject: true` cancels the staged downgrade and keeps the current tier.
     * `reject: false` confirms the downgrade.
     */
    buildApproveTierDowngradeTx(params: ApproveTierDowngradeParams): Promise<string>;
    /**
     * Derive the TierConfig PDA.
     * Seed: b"tier_config"  (matches initialize_tier_config.rs)
     */
    getTierConfigPDA(): [PublicKey, number];
    /**
     * Resolve which MasterExecutionVault columns to update given a change type.
     * Upgrades write currentTier immediately and clear any pending downgrade.
     * Downgrade staging sets pendingDowngradeTier (currentTier stays).
     * Downgrade approval/rejection clears pendingDowngradeTier and
     * optionally writes the new currentTier.
     */
    private buildVaultTierUpdate;
}
export declare const tierService: TierService;
export {};
