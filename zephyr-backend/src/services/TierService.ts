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
import { prisma } from "@zephyr/db";
import { solanaService } from "@zephyr/core";
import { logger } from "@zephyr/core";
import { NotFoundError, BadRequestError } from "@zephyr/core";
import { TierChangeType } from "@zephyr/db";

const log = logger.child({ module: "TierService" });

// ─── Helper functions ─────────────────────────────────────────────────────────

// On-chain values are stored in microdollars (USD * 1_000_000)
// Convert to actual USD for API responses
function microUsdToUsd(microUsd: bigint | number | string | null | undefined): string {
  if (!microUsd) return "0";
  const num = typeof microUsd === "bigint" 
    ? Number(microUsd) 
    : typeof microUsd === "string" 
      ? parseInt(microUsd) 
      : microUsd;
  return (num / 1_000_000).toString();
}

// ─── Tier metadata (mirrors tier_index constants in state/tier_config.rs) ────

export const TIER_LABELS: Record<number, string> = {
  0: "Community Trader", // New vaults start here; Tier 0 deprecated
  1: "Community Trader",
  2: "Rising Trader",
  3: "Verified Alpha",
  4: "Elite Alpha",
  5: "Institutional Alpha",
};

export const TIER_SHORT_LABELS: Record<number, string> = {
  0: "Community", // New vaults start here; Tier 0 deprecated
  1: "Community",
  2: "Rising",
  3: "Verified",
  4: "Elite",
  5: "Institutional",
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
      currentTierLabel: TIER_SHORT_LABELS[vault.currentTier] ?? "Unknown",
      pendingDowngradeTier: vault.pendingDowngradeTier,
      pendingDowngradeTierLabel:
        vault.pendingDowngradeTier > 0 ? TIER_SHORT_LABELS[vault.pendingDowngradeTier] : null,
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
    
    log.info("Fetching protocol TierConfig", { 
      tierConfigPda: tierConfigPda.toBase58(),
      programId: solanaService.getProgramId().toBase58() 
    });

    try {
      // NOTE: 'tierConfig' account type will be available in the IDL
      // after the M3 smart contract is compiled and deployed.
      // Until then this will throw and the catch block returns a 400.
      const config = await (program.account as any).tierConfig.fetch(tierConfigPda);
      
      log.info("Successfully fetched protocol TierConfig", { tierConfigPda: tierConfigPda.toBase58() });

      // Map the individual named fields into the unified array format
      // Note: On-chain values are stored in microdollars (USD * 1e6), convert to USD
      const tiers = [
        {
          tierIndex: 1,
          label: TIER_LABELS[1],
          minVolumeUsd: microUsdToUsd(config.communityMinVolumeUsd),
          minAumUsd: "0",
          maxDrawdownBps: config.communityMaxDrawdownBps ?? 0,
          maxDrawdownPct: ((config.communityMaxDrawdownBps ?? 0) / 100).toFixed(2),
          minTrackRecordDays: config.communityMinActivityDays ?? 0,
          minCopiers: config.communityMinCopiers ?? 0,
          requiredFlags: 0,
          traderFeeBps: config.communityTraderFeeBps ?? 0,
          platformFeeBps: 10_000 - (config.communityTraderFeeBps ?? 0),
          traderFeePct: ((config.communityTraderFeeBps ?? 0) / 100).toFixed(2),
        },
        {
          tierIndex: 2,
          label: TIER_LABELS[2],
          minVolumeUsd: microUsdToUsd(config.risingMinVolumeUsd),
          minAumUsd: microUsdToUsd(config.risingMinAumUsd),
          maxDrawdownBps: config.risingMaxDrawdownBps ?? 0,
          maxDrawdownPct: ((config.risingMaxDrawdownBps ?? 0) / 100).toFixed(2),
          minTrackRecordDays: config.risingMinTrackRecordDays ?? 0,
          minCopiers: 0,
          requiredFlags: 0,
          traderFeeBps: config.risingTraderFeeBps ?? 0,
          platformFeeBps: 10_000 - (config.risingTraderFeeBps ?? 0),
          traderFeePct: ((config.risingTraderFeeBps ?? 0) / 100).toFixed(2),
        },
        {
          tierIndex: 3,
          label: TIER_LABELS[3],
          minVolumeUsd: microUsdToUsd(config.verifiedMinVolumeUsd),
          minAumUsd: microUsdToUsd(config.verifiedMinAumUsd),
          maxDrawdownBps: config.verifiedMaxDrawdownBps ?? 0,
          maxDrawdownPct: ((config.verifiedMaxDrawdownBps ?? 0) / 100).toFixed(2),
          minTrackRecordDays: config.verifiedMinTrackRecordDays ?? 0,
          minCopiers: config.verifiedMinCopiers ?? 0,
          requiredFlags: VERIFIED_FLAGS.RISK_ADJ_RETURN_POSITIVE,
          traderFeeBps: config.verifiedTraderFeeBps ?? 0,
          platformFeeBps: 10_000 - (config.verifiedTraderFeeBps ?? 0),
          traderFeePct: ((config.verifiedTraderFeeBps ?? 0) / 100).toFixed(2),
        },
        {
          tierIndex: 4,
          label: TIER_LABELS[4],
          minVolumeUsd: microUsdToUsd(config.eliteMinVolumeUsd),
          minAumUsd: microUsdToUsd(config.eliteMinAumUsd),
          maxDrawdownBps: config.eliteMaxDrawdownBps ?? 0,
          maxDrawdownPct: ((config.eliteMaxDrawdownBps ?? 0) / 100).toFixed(2),
          minTrackRecordDays: config.eliteMinTrackRecordDays ?? 0,
          minCopiers: config.eliteMinCopiers ?? 0,
          requiredFlags: VERIFIED_FLAGS.COPIER_PNL_NET_POSITIVE | VERIFIED_FLAGS.RISK_ADJ_RETURN_POSITIVE,
          traderFeeBps: config.eliteTraderFeeBps ?? 0,
          platformFeeBps: 10_000 - (config.eliteTraderFeeBps ?? 0),
          traderFeePct: ((config.eliteTraderFeeBps ?? 0) / 100).toFixed(2),
        },
        {
          tierIndex: 5,
          label: TIER_LABELS[5],
          minVolumeUsd: microUsdToUsd(config.institutionalMinVolumeUsd),
          minAumUsd: microUsdToUsd(config.institutionalMinAumUsd),
          maxDrawdownBps: config.institutionalMaxDrawdownBps ?? 0,
          maxDrawdownPct: ((config.institutionalMaxDrawdownBps ?? 0) / 100).toFixed(2),
          minTrackRecordDays: config.institutionalMinTrackRecordDays ?? 0,
          minCopiers: 0,
          requiredFlags: VERIFIED_FLAGS.IDENTITY_VERIFIED | VERIFIED_FLAGS.GOVERNANCE_APPROVED,
          traderFeeBps: config.institutionalTraderFeeBps ?? 0,
          platformFeeBps: 10_000 - (config.institutionalTraderFeeBps ?? 0),
          traderFeePct: ((config.institutionalTraderFeeBps ?? 0) / 100).toFixed(2),
        },
      ];

      return {
        authority: config.authority.toBase58(),
        admin: config.admin.toBase58(),
        tierConfigPda: tierConfigPda.toBase58(),
        tiers,
      };
    } catch (err: any) {
      log.error("Failed to fetch protocol TierConfig", { 
        err: err.message, 
        stack: err.stack,
        tierConfigPda: tierConfigPda.toBase58(),
        programId: solanaService.getProgramId().toBase58()
      });
      throw new BadRequestError(
        `TierConfig fetch failed: ${err.message}. Ensure the account exists on the configured cluster.`
      );
    }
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
}

export const tierService = new TierService();
