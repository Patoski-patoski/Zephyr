// zephyr-analytics/src/services/TierService.ts
//
// Week 9 — M3 Tier System
//
// Responsibilities:
//   - Record tier changes (called from the indexer event handlers)

import { prisma } from "@zephyr/db";
import { logger } from "@zephyr/core";
import { TierChangeType } from "@zephyr/db";

const log = logger.child({ module: "TierService" });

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

// ─── Service

class TierService {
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
          criteriaSnapshot: criteriaSnapshot
            ? (criteriaSnapshot as any)
            : undefined,
        },
      }),

      prisma.masterExecutionVault.update({
        where: { id: masterExecutionVaultId },
        data: this.buildVaultTierUpdate(changeType, toTier, confirmedSlot),
      }),
    ]);

    log.info("Tier change recorded", { masterExecutionVaultId, changeType });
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
