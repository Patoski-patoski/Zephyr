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

import { PublicKey, Transaction } from "@solana/web3.js";
import { prisma } from "../database/client";
import solanaService from "./SolanaService";
import logger from "../config/logger";
import { NotFoundError, BadRequestError } from "../utils/errors/ApiError";
import { TierChangeType } from "../generated/prisma/enums";

const log = logger.child({ module: "TierService" });

// ─── Tier metadata (mirrors tier_index constants in state/tier_config.rs) ────

export const TIER_LABELS: Record<number, string> = {
  0: "Unranked",
  1: "Community Trader",
  2: "Rising Trader",
  3: "Verified Alpha",
  4: "Elite Alpha",
  5: "Institutional Alpha",
};

// ─── verified_flags bitmask constants (mirrors verified_flags module in SC) ──

export const VERIFIED_FLAGS = {
  IDENTITY_VERIFIED: 0b0001, // bit 0 — required: Institutional Alpha
  RISK_ADJ_RETURN_POSITIVE: 0b0010, // bit 1 — required: Verified Alpha+
  COPIER_PNL_NET_POSITIVE: 0b0100, // bit 2 — required: Elite Alpha+
  GOVERNANCE_APPROVED: 0b1000, // bit 3 — required: Institutional Alpha
} as const;

// ─── Parameter types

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
  newFlags: number; // 0–15 (4-bit bitmask)
}

interface ApproveTierDowngradeParams {
  adminWallet: string;
  masterVaultPda: string;
  reject: boolean;
}

// ─── Service

class TierService {
  // ── Read: current tier state

  /**
   * Full tier state for a master vault, looked up by the master's wallet
   * address. Enriches the raw DB fields with human-readable labels and a
   * decoded verified_flags breakdown so the frontend never has to do
   * bitmask arithmetic.
   */
  public async getTierState(masterWallet: string) {
    const vault = await prisma.masterExecutionVault.findUnique({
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
      throw new NotFoundError("Master vault not found");
    }

    return {
      vaultPda: vault.vaultPda,
      masterWallet: vault.masterWallet,
      // ── Tier state
      currentTier: vault.currentTier,
      currentTierLabel: TIER_LABELS[vault.currentTier] ?? "Unknown",
      pendingDowngradeTier: vault.pendingDowngradeTier,
      pendingDowngradeTierLabel:
        vault.pendingDowngradeTier > 0 ? TIER_LABELS[vault.pendingDowngradeTier] : null,
      hasPendingDowngrade: vault.pendingDowngradeTier > 0,
      tierConfirmedSlot: vault.tierConfirmedSlot.toString(),
      // ── Verified flags (decoded)
      verifiedFlags: vault.verifiedFlags,
      verifiedFlagsDecoded: {
        identityVerified: (vault.verifiedFlags & VERIFIED_FLAGS.IDENTITY_VERIFIED) !== 0,
        riskAdjReturnPositive:
          (vault.verifiedFlags & VERIFIED_FLAGS.RISK_ADJ_RETURN_POSITIVE) !== 0,
        copierPnlNetPositive: (vault.verifiedFlags & VERIFIED_FLAGS.COPIER_PNL_NET_POSITIVE) !== 0,
        governanceApproved: (vault.verifiedFlags & VERIFIED_FLAGS.GOVERNANCE_APPROVED) !== 0,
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
  public async getTierHistory(masterExecutionVaultId: string, limit = 50) {
    return prisma.tierHistoryEntry.findMany({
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
  public async getPerformanceSnapshots(masterExecutionVaultId: string, days = 30) {
    const cappedDays = Math.min(days, 365);
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - cappedDays);
    since.setUTCHours(0, 0, 0, 0);

    return prisma.performanceSnapshot.findMany({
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
  public async getProtocolTierConfig() {
    const [tierConfigPda] = this.getTierConfigPDA();
    const program = solanaService.getProgram();

    try {
      // NOTE: 'tierConfig' account type will be available in the IDL
      // after the M3 smart contract is compiled and deployed.
      // Until then this will throw and the catch block returns a 400.
      const config = await (program.account as any).tierConfig.fetch(tierConfigPda);

      // Normalise the five parallel arrays into a readable tier array
      const TIER_COUNT = 5;
      const tiers = Array.from({ length: TIER_COUNT }, (_, i) => ({
        tierIndex: i + 1,
        label: TIER_LABELS[i + 1],
        minVolumeUsd: config.minVolumeUsd[i]?.toString() ?? "0",
        minAumUsd: config.minAumUsd[i]?.toString() ?? "0",
        maxDrawdownBps: config.maxDrawdownBps[i] ?? 0,
        maxDrawdownPct: ((config.maxDrawdownBps[i] ?? 0) / 100).toFixed(2),
        minTrackRecordDays: config.minTrackRecordDays[i] ?? 0,
        minCopiers: config.minCopiers[i] ?? 0,
        requiredFlags: config.requiredFlags[i] ?? 0,
        traderFeeBps: config.traderFeeBps[i] ?? 0,
        platformFeeBps: 10_000 - (config.traderFeeBps[i] ?? 0),
        traderFeePct: ((config.traderFeeBps[i] ?? 0) / 100).toFixed(2),
      }));

      return {
        authority: config.authority.toBase58(),
        admin: config.admin.toBase58(),
        tierConfigPda: tierConfigPda.toBase58(),
        tiers,
      };
    } catch (err: any) {
      log.error("Failed to fetch protocol TierConfig", { err: err.message });
      throw new BadRequestError(
        "TierConfig has not been initialised on-chain yet. " + "Run initialize_tier_config first.",
      );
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
  public async recordTierChange(params: RecordTierChangeParams): Promise<void> {
    const {
      masterExecutionVaultId,
      fromTier,
      toTier,
      changeType,
      confirmedSlot,
      txSignature,
      actorWallet,
      criteriaSnapshot,
    } = params;

    log.info("Recording tier change", {
      masterExecutionVaultId,
      fromTier,
      toTier,
      changeType,
    });

    // Write the audit entry and sync the vault columns in one transaction
    await prisma.$transaction([
      prisma.tierHistoryEntry.create({
        data: {
          masterExecutionVaultId,
          fromTier,
          toTier,
          changeType,
          confirmedSlot,
          txSignature: txSignature ?? null,
          actorWallet: actorWallet ?? null,
          criteriaSnapshot: criteriaSnapshot ? (criteriaSnapshot as any) : undefined,
        },
      }),

      prisma.masterExecutionVault.update({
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
  public async buildSetVerifiedFlagsTx(params: SetVerifiedFlagsParams): Promise<string> {
    const { adminWallet, masterVaultPda, newFlags } = params;

    if (newFlags < 0 || newFlags > 0b1111) {
      throw new BadRequestError("newFlags must be a 4-bit value (0–15)");
    }

    log.info("Building set_verified_flags tx", { masterVaultPda, newFlags });

    const connection = solanaService.getConnection();
    const program = solanaService.getProgram();
    const adminPubkey = new PublicKey(adminWallet);
    const vaultPubkey = new PublicKey(masterVaultPda);
    const [tierConfigPda] = this.getTierConfigPDA();

    const ix = await (program.methods as any)
      .setVerifiedFlags(newFlags)
      .accountsPartial({
        admin: adminPubkey,
        masterVault: vaultPubkey,
        tierConfig: tierConfigPda,
      })
      .instruction();

    const tx = new Transaction().add(ix);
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
  public async buildApproveTierDowngradeTx(params: ApproveTierDowngradeParams): Promise<string> {
    const { adminWallet, masterVaultPda, reject } = params;

    log.info("Building approve_tier_downgrade tx", { masterVaultPda, reject });

    const connection = solanaService.getConnection();
    const program = solanaService.getProgram();
    const adminPubkey = new PublicKey(adminWallet);
    const vaultPubkey = new PublicKey(masterVaultPda);
    const [tierConfigPda] = this.getTierConfigPDA();

    const ix = await (program.methods as any)
      .approveTierDowngrade(reject)
      .accountsPartial({
        admin: adminPubkey,
        masterVault: vaultPubkey,
        tierConfig: tierConfigPda,
      })
      .instruction();

    const tx = new Transaction().add(ix);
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
  public getTierConfigPDA(): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("tier_config")],
      solanaService.getProgramId(),
    );
  }

  /**
   * Resolve which MasterExecutionVault columns to update given a change type.
   * Upgrades write currentTier immediately and clear any pending downgrade.
   * Downgrade staging sets pendingDowngradeTier (currentTier stays).
   * Downgrade approval/rejection clears pendingDowngradeTier and
   * optionally writes the new currentTier.
   */
  private buildVaultTierUpdate(
    changeType: TierChangeType,
    toTier: number,
    confirmedSlot: bigint,
  ): Record<string, unknown> {
    const slotUpdate = { tierConfirmedSlot: confirmedSlot };

    switch (changeType) {
      case TierChangeType.UPGRADE:
        return {
          currentTier: toTier,
          pendingDowngradeTier: 0, // clear any staged downgrade
          ...slotUpdate,
        };

      case TierChangeType.DOWNGRADE_STAGED:
        return {
          pendingDowngradeTier: toTier, // currentTier unchanged until approved
          ...slotUpdate,
        };

      case TierChangeType.DOWNGRADE_APPROVED:
        return {
          currentTier: toTier,
          pendingDowngradeTier: 0,
          ...slotUpdate,
        };

      case TierChangeType.DOWNGRADE_REJECTED:
        return {
          pendingDowngradeTier: 0, // clear, currentTier stays
          ...slotUpdate,
        };

      case TierChangeType.ADMIN_SET:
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

export const tierService = new TierService();
