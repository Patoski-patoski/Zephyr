"use strict";
// backend/src/services/TierService.ts
//
// Week 9 — M3 Tier System
//
// Responsibilities:
//   - Read current tier state for a master vault (from DB)
//   - Read tier change history (TierHistoryEntry[])
//   - Read performance snapshots (PerformanceSnapshot[])
//   - Fetch and normalise the on-chain TierConfig PDA
//   - Record tier changes (called from the indexer event handlers)
//   - Build unsigned admin transactions: set_verified_flags, approve_tier_downgrade
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.tierService = exports.VERIFIED_FLAGS = exports.TIER_LABELS = void 0;
const web3_js_1 = require("@solana/web3.js");
const db_1 = require("@zephyr/db");
const SolanaService_1 = __importDefault(require("./SolanaService"));
const logger_1 = __importDefault(require("../config/logger"));
const ApiError_1 = require("../utils/errors/ApiError");
const db_2 = require("@zephyr/db");
const log = logger_1.default.child({ module: "TierService" });
// ─── Tier metadata (mirrors tier_index constants in state/tier_config.rs) ────
exports.TIER_LABELS = {
    0: "Unranked",
    1: "Community Trader",
    2: "Rising Trader",
    3: "Verified Alpha",
    4: "Elite Alpha",
    5: "Institutional Alpha",
};
// ─── verified_flags bitmask constants (mirrors verified_flags module in SC) ──
exports.VERIFIED_FLAGS = {
    IDENTITY_VERIFIED: 0b0001, // bit 0 — required: Institutional Alpha
    RISK_ADJ_RETURN_POSITIVE: 0b0010, // bit 1 — required: Verified Alpha+
    COPIER_PNL_NET_POSITIVE: 0b0100, // bit 2 — required: Elite Alpha+
    GOVERNANCE_APPROVED: 0b1000, // bit 3 — required: Institutional Alpha
};
// ─── Service
class TierService {
    // ── Read: current tier state
    /**
     * Full tier state for a master vault, looked up by the master's wallet
     * address. Enriches the raw DB fields with human-readable labels and a
     * decoded verified_flags breakdown so the frontend never has to do
     * bitmask arithmetic.
     */
    async getTierState(masterWallet) {
        const vault = await db_1.prisma.masterExecutionVault.findUnique({
            where: { masterWallet },
            select: {
                id: true,
                vaultPda: true,
                masterWallet: true,
                currentTier: true,
                pendingDowngradeTier: true,
                tierConfirmedSlot: true,
                verifiedFlags: true,
                // Rolling metrics — passed as TradeParams into call_trade
                daysActive: true,
                winRateBps: true,
                rollingVolumeUsd: true,
                rollingAumUsd: true,
                maxDrawdownBps: true,
                copierRetentionBps: true,
                // Display extras
                totalTrades: true,
                isPaused: true,
                createdAt: true,
                _count: {
                    select: { copierVaults: true },
                },
            },
        });
        if (!vault) {
            throw new ApiError_1.NotFoundError("Master vault not found");
        }
        return {
            vaultPda: vault.vaultPda,
            masterWallet: vault.masterWallet,
            // ── Tier state
            currentTier: vault.currentTier,
            currentTierLabel: exports.TIER_LABELS[vault.currentTier] ?? "Unknown",
            pendingDowngradeTier: vault.pendingDowngradeTier,
            pendingDowngradeTierLabel: vault.pendingDowngradeTier > 0 ? exports.TIER_LABELS[vault.pendingDowngradeTier] : null,
            hasPendingDowngrade: vault.pendingDowngradeTier > 0,
            tierConfirmedSlot: vault.tierConfirmedSlot.toString(),
            // ── Verified flags (decoded)
            verifiedFlags: vault.verifiedFlags,
            verifiedFlagsDecoded: {
                identityVerified: (vault.verifiedFlags & exports.VERIFIED_FLAGS.IDENTITY_VERIFIED) !== 0,
                riskAdjReturnPositive: (vault.verifiedFlags & exports.VERIFIED_FLAGS.RISK_ADJ_RETURN_POSITIVE) !== 0,
                copierPnlNetPositive: (vault.verifiedFlags & exports.VERIFIED_FLAGS.COPIER_PNL_NET_POSITIVE) !== 0,
                governanceApproved: (vault.verifiedFlags & exports.VERIFIED_FLAGS.GOVERNANCE_APPROVED) !== 0,
            },
            // ── Rolling metrics
            metrics: {
                daysActive: vault.daysActive,
                winRateBps: vault.winRateBps,
                winRatePct: (vault.winRateBps / 100).toFixed(2),
                rollingVolumeUsd: vault.rollingVolumeUsd.toString(),
                rollingAumUsd: vault.rollingAumUsd.toString(),
                maxDrawdownBps: vault.maxDrawdownBps,
                maxDrawdownPct: (vault.maxDrawdownBps / 100).toFixed(2),
                copierRetentionBps: vault.copierRetentionBps,
                copierRetentionPct: (vault.copierRetentionBps / 100).toFixed(2),
                activeCopiers: vault._count.copierVaults,
            },
            // ── Status
            isPaused: vault.isPaused,
            totalTrades: vault.totalTrades,
            createdAt: vault.createdAt,
        };
    }
    // ── Read: tier history
    /**
     * Ordered tier-change audit log for a vault, newest first.
     * `limit` is capped at 100 to mirror the paginationSchema convention.
     */
    async getTierHistory(masterExecutionVaultId, limit = 50) {
        return db_1.prisma.tierHistoryEntry.findMany({
            where: { masterExecutionVaultId },
            orderBy: { createdAt: "desc" },
            take: Math.min(limit, 100),
            select: {
                id: true,
                fromTier: true,
                toTier: true,
                changeType: true,
                confirmedSlot: true,
                txSignature: true,
                actorWallet: true,
                criteriaSnapshot: true,
                createdAt: true,
            },
        });
    }
    // ── Read: performance snapshots
    /**
     * Last `days` daily snapshots for a vault, newest first.
     * Capped at 365 to avoid runaway queries.
     */
    async getPerformanceSnapshots(masterExecutionVaultId, days = 30) {
        const cappedDays = Math.min(days, 365);
        const since = new Date();
        since.setUTCDate(since.getUTCDate() - cappedDays);
        since.setUTCHours(0, 0, 0, 0);
        return db_1.prisma.performanceSnapshot.findMany({
            where: {
                masterExecutionVaultId,
                snapshotDate: { gte: since },
            },
            orderBy: { snapshotDate: "desc" },
            select: {
                id: true,
                snapshotDate: true,
                dailyVolumeUsd: true,
                dailyTrades: true,
                dailyWinningTrades: true,
                dailyFeesEarnedRaw: true,
                rolling30dVolumeUsd: true,
                rolling30dAumUsd: true,
                winRateBps: true,
                maxDrawdownBps: true,
                copierCount: true,
                copierRetentionBps: true,
                tierAtSnapshot: true,
                createdAt: true,
            },
        });
    }
    // ── Read: on-chain TierConfig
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
    async getProtocolTierConfig() {
        const [tierConfigPda] = this.getTierConfigPDA();
        const program = SolanaService_1.default.getProgram();
        try {
            // NOTE: 'tierConfig' account type will be available in the IDL
            // after the M3 smart contract is compiled and deployed.
            // Until then this will throw and the catch block returns a 400.
            const config = await program.account.tierConfig.fetch(tierConfigPda);
            // Normalise the five parallel arrays into a readable tier array
            const TIER_COUNT = 5;
            const tiers = Array.from({ length: TIER_COUNT }, (_, i) => ({
                tierIndex: i + 1,
                label: exports.TIER_LABELS[i + 1],
                minVolumeUsd: config.minVolumeUsd[i]?.toString() ?? "0",
                minAumUsd: config.minAumUsd[i]?.toString() ?? "0",
                maxDrawdownBps: config.maxDrawdownBps[i] ?? 0,
                maxDrawdownPct: ((config.maxDrawdownBps[i] ?? 0) / 100).toFixed(2),
                minTrackRecordDays: config.minTrackRecordDays[i] ?? 0,
                minCopiers: config.minCopiers[i] ?? 0,
                requiredFlags: config.requiredFlags[i] ?? 0,
                traderFeeBps: config.traderFeeBps[i] ?? 0,
                platformFeeBps: 10000 - (config.traderFeeBps[i] ?? 0),
                traderFeePct: ((config.traderFeeBps[i] ?? 0) / 100).toFixed(2),
            }));
            return {
                authority: config.authority.toBase58(),
                admin: config.admin.toBase58(),
                tierConfigPda: tierConfigPda.toBase58(),
                tiers,
            };
        }
        catch (err) {
            log.error("Failed to fetch protocol TierConfig", { err: err.message });
            throw new ApiError_1.BadRequestError("TierConfig has not been initialised on-chain yet. " + "Run initialize_tier_config first.");
        }
    }
    // ── Write: record a tier change
    /**
     * Append-only write called by the indexer when it catches:
     *   TierUpgradedEvent, TierDowngradeStagedEvent,
     *   TierDowngradeApprovedEvent, TierDowngradeRejectedEvent,
     *   VerifiedFlagsChangedEvent (when flags change triggers a tier move).
     *
     * Also updates the mirror columns on MasterExecutionVault so the DB
     * stays consistent with the chain without waiting for the next sync.
     */
    async recordTierChange(params) {
        const { masterExecutionVaultId, fromTier, toTier, changeType, confirmedSlot, txSignature, actorWallet, criteriaSnapshot, } = params;
        log.info("Recording tier change", {
            masterExecutionVaultId,
            fromTier,
            toTier,
            changeType,
        });
        // Write the audit entry and sync the vault columns in one transaction
        await db_1.prisma.$transaction([
            db_1.prisma.tierHistoryEntry.create({
                data: {
                    masterExecutionVaultId,
                    fromTier,
                    toTier,
                    changeType,
                    confirmedSlot,
                    txSignature: txSignature ?? null,
                    actorWallet: actorWallet ?? null,
                    criteriaSnapshot: criteriaSnapshot ? criteriaSnapshot : undefined,
                },
            }),
            db_1.prisma.masterExecutionVault.update({
                where: { id: masterExecutionVaultId },
                data: this.buildVaultTierUpdate(changeType, toTier, confirmedSlot),
            }),
        ]);
        log.info("Tier change recorded", { masterExecutionVaultId, changeType });
    }
    // ── Build: admin transactions
    /**
     * Build an unsigned set_verified_flags transaction.
     * Admin signs client-side (same pattern as RiskService.buildUpdateRiskParamsTx).
     *
     * newFlags is a 4-bit bitmask — see VERIFIED_FLAGS constants above.
     */
    async buildSetVerifiedFlagsTx(params) {
        const { adminWallet, masterVaultPda, newFlags } = params;
        if (newFlags < 0 || newFlags > 0b1111) {
            throw new ApiError_1.BadRequestError("newFlags must be a 4-bit value (0–15)");
        }
        log.info("Building set_verified_flags tx", { masterVaultPda, newFlags });
        const connection = SolanaService_1.default.getConnection();
        const program = SolanaService_1.default.getProgram();
        const adminPubkey = new web3_js_1.PublicKey(adminWallet);
        const vaultPubkey = new web3_js_1.PublicKey(masterVaultPda);
        const [tierConfigPda] = this.getTierConfigPDA();
        const ix = await program.methods
            .setVerifiedFlags(newFlags)
            .accountsPartial({
            admin: adminPubkey,
            masterVault: vaultPubkey,
            tierConfig: tierConfigPda,
        })
            .instruction();
        const tx = new web3_js_1.Transaction().add(ix);
        tx.feePayer = adminPubkey;
        const { blockhash } = await connection.getLatestBlockhash();
        tx.recentBlockhash = blockhash;
        return tx.serialize({ requireAllSignatures: false }).toString("base64");
    }
    /**
     * Build an unsigned approve_tier_downgrade transaction.
     * `reject: true` cancels the staged downgrade and keeps the current tier.
     * `reject: false` confirms the downgrade.
     */
    async buildApproveTierDowngradeTx(params) {
        const { adminWallet, masterVaultPda, reject } = params;
        log.info("Building approve_tier_downgrade tx", { masterVaultPda, reject });
        const connection = SolanaService_1.default.getConnection();
        const program = SolanaService_1.default.getProgram();
        const adminPubkey = new web3_js_1.PublicKey(adminWallet);
        const vaultPubkey = new web3_js_1.PublicKey(masterVaultPda);
        const [tierConfigPda] = this.getTierConfigPDA();
        const ix = await program.methods
            .approveTierDowngrade(reject)
            .accountsPartial({
            admin: adminPubkey,
            masterVault: vaultPubkey,
            tierConfig: tierConfigPda,
        })
            .instruction();
        const tx = new web3_js_1.Transaction().add(ix);
        tx.feePayer = adminPubkey;
        const { blockhash } = await connection.getLatestBlockhash();
        tx.recentBlockhash = blockhash;
        return tx.serialize({ requireAllSignatures: false }).toString("base64");
    }
    // ── Helpers
    /**
     * Derive the TierConfig PDA.
     * Seed: b"tier_config"  (matches initialize_tier_config.rs)
     */
    getTierConfigPDA() {
        return web3_js_1.PublicKey.findProgramAddressSync([Buffer.from("tier_config")], SolanaService_1.default.getProgramId());
    }
    /**
     * Resolve which MasterExecutionVault columns to update given a change type.
     * Upgrades write currentTier immediately and clear any pending downgrade.
     * Downgrade staging sets pendingDowngradeTier (currentTier stays).
     * Downgrade approval/rejection clears pendingDowngradeTier and
     * optionally writes the new currentTier.
     */
    buildVaultTierUpdate(changeType, toTier, confirmedSlot) {
        const slotUpdate = { tierConfirmedSlot: confirmedSlot };
        switch (changeType) {
            case db_2.TierChangeType.UPGRADE:
                return {
                    currentTier: toTier,
                    pendingDowngradeTier: 0, // clear any staged downgrade
                    ...slotUpdate,
                };
            case db_2.TierChangeType.DOWNGRADE_STAGED:
                return {
                    pendingDowngradeTier: toTier, // currentTier unchanged until approved
                    ...slotUpdate,
                };
            case db_2.TierChangeType.DOWNGRADE_APPROVED:
                return {
                    currentTier: toTier,
                    pendingDowngradeTier: 0,
                    ...slotUpdate,
                };
            case db_2.TierChangeType.DOWNGRADE_REJECTED:
                return {
                    pendingDowngradeTier: 0, // clear, currentTier stays
                    ...slotUpdate,
                };
            case db_2.TierChangeType.ADMIN_SET:
                return {
                    currentTier: toTier,
                    pendingDowngradeTier: 0,
                    ...slotUpdate,
                };
            default:
                return slotUpdate;
        }
    }
}
exports.tierService = new TierService();
