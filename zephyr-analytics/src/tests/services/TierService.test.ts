// zephyr-analytics/src/tests/services/TierService.test.ts

import { tierService } from "../../services/TierService";
import { prisma, TierChangeType } from "@zephyr/db";

jest.mock("@zephyr/db", () => ({
  prisma: {
    $transaction: jest.fn().mockResolvedValue([{}]),
    tierHistoryEntry: {
      create: jest.fn(),
    },
    masterExecutionVault: {
      update: jest.fn(),
    },
  },
  TierChangeType: {
    UPGRADE: "UPGRADE",
    DOWNGRADE_STAGED: "DOWNGRADE_STAGED",
    DOWNGRADE_APPROVED: "DOWNGRADE_APPROVED",
    DOWNGRADE_REJECTED: "DOWNGRADE_REJECTED",
    ADMIN_SET: "ADMIN_SET",
  },
}));

describe("TierService (Analytics)", () => {
  const VAULT_ID = "vault-1";
  const SLOT = BigInt(100);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("successfully records a tier upgrade", async () => {
    await tierService.recordTierChange({
      masterExecutionVaultId: VAULT_ID,
      fromTier: 1,
      toTier: 2,
      changeType: TierChangeType.UPGRADE,
      confirmedSlot: SLOT,
    });

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.tierHistoryEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          masterExecutionVaultId: VAULT_ID,
          fromTier: 1,
          toTier: 2,
          changeType: TierChangeType.UPGRADE,
          confirmedSlot: SLOT,
        }),
      }),
    );
    expect(prisma.masterExecutionVault.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: VAULT_ID },
        data: expect.objectContaining({
          currentTier: 2,
          pendingDowngradeTier: 0,
          tierConfirmedSlot: SLOT,
        }),
      }),
    );
  });

  it("successfully records a staged downgrade", async () => {
    await tierService.recordTierChange({
      masterExecutionVaultId: VAULT_ID,
      fromTier: 3,
      toTier: 2,
      changeType: TierChangeType.DOWNGRADE_STAGED,
      confirmedSlot: SLOT,
    });

    expect(prisma.masterExecutionVault.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: VAULT_ID },
        data: expect.objectContaining({
          pendingDowngradeTier: 2,
          tierConfirmedSlot: SLOT,
        }),
      }),
    );
    // currentTier should NOT be updated on staging
    expect(prisma.masterExecutionVault.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentTier: 2,
        }),
      }),
    );
  });
});
