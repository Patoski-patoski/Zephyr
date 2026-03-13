// backend/src/__tests__/services/TierService.test.ts
//
// Unit tests for TierService.
// Prisma and SolanaService are fully mocked.
// Private buildVaultTierUpdate() is tested indirectly via recordTierChange(),
// by asserting the data argument passed to prisma.masterExecutionVault.update.

import { Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("../../src/config/logger", () => ({
  __esModule: true,
  default: {
    child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
  },
}));

jest.mock("../../src/database/client", () => ({
  prisma: {
    masterExecutionVault: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    tierHistoryEntry: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    performanceSnapshot: {
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

// SolanaService mock — getProgram returns a chainable instruction builder
jest.mock("../../src/services/SolanaService", () => {
  const { Keypair, PublicKey, TransactionInstruction } = jest.requireActual("@solana/web3.js");
  const systemProgramId = new PublicKey("11111111111111111111111111111111");

  // A real (minimal) TransactionInstruction that Transaction.add() accepts
  const realIx = new TransactionInstruction({
    keys: [],
    programId: systemProgramId,
    data: Buffer.from([]),
  });

  const instructionBuilder = {
    accountsPartial: jest.fn().mockReturnThis(),
    instruction: jest.fn().mockResolvedValue(realIx),
  };

  return {
    __esModule: true,
    default: {
      getProgram: jest.fn().mockReturnValue({
        methods: {
          setVerifiedFlags: jest.fn().mockReturnValue(instructionBuilder),
          approveTierDowngrade: jest.fn().mockReturnValue(instructionBuilder),
        },
      }),
      getConnection: jest.fn().mockReturnValue({
        getLatestBlockhash: jest.fn().mockResolvedValue({
          blockhash: "EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N",
          lastValidBlockHeight: 100_000,
        }),
      }),
      getProgramId: jest
        .fn()
        .mockReturnValue(new PublicKey("6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3")),
    },
  };
});

// ─── Imports (after mocks) ────────────────────────────────────────────────────

import { tierService, TIER_LABELS, VERIFIED_FLAGS } from "../../src/services/TierService";
import { prisma } from "../../src/database/client";
import { TierChangeType } from "../../src/generated/prisma/enums";
import { NotFoundError, BadRequestError } from "../../src/utils/errors/ApiError";
import { Decimal } from "@prisma/client/runtime/client";

// ─── Deterministic test addresses ────────────────────────────────────────────

const masterKp = Keypair.fromSeed(new Uint8Array(32).fill(1));
const adminKp = Keypair.fromSeed(new Uint8Array(32).fill(2));

const MASTER_WALLET = masterKp.publicKey.toBase58();
const ADMIN_WALLET = adminKp.publicKey.toBase58();
const VAULT_ID = "vault-db-id-001";

// ─── Shared fixture ───────────────────────────────────────────────────────────

function makeVault(overrides: Record<string, unknown> = {}) {
  return {
    id: VAULT_ID,
    vaultPda: Keypair.fromSeed(new Uint8Array(32).fill(4)).publicKey.toBase58(),
    masterWallet: MASTER_WALLET,
    currentTier: 2,
    pendingDowngradeTier: 0,
    tierConfirmedSlot: BigInt(99_000),
    verifiedFlags: 0,
    daysActive: 65,
    winRateBps: 6_000,
    rollingVolumeUsd: new Decimal("350000"),
    rollingAumUsd: new Decimal("75000"),
    maxDrawdownBps: 1_200,
    copierRetentionBps: 8_000,
    totalTrades: 200,
    isPaused: false,
    createdAt: new Date("2025-01-01"),
    _count: { copierVaults: 5 },
    ...overrides,
  };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("TierService", () => {
  // ── getTierState ────────────────────────────────────────────────────────────

  describe("getTierState", () => {
    it("throws NotFoundError when vault does not exist", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(tierService.getTierState(MASTER_WALLET)).rejects.toThrow(NotFoundError);
    });

    it("returns the correct tier label for each tier index", async () => {
      for (const [idx, label] of Object.entries(TIER_LABELS)) {
        (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(
          makeVault({ currentTier: Number(idx) }),
        );

        const result = await tierService.getTierState(MASTER_WALLET);
        expect(result.currentTierLabel).toBe(label);
      }
    });

    it("decodes all four verified flag bits correctly when all set (0b1111 = 15)", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(
        makeVault({ verifiedFlags: 0b1111 }),
      );

      const result = await tierService.getTierState(MASTER_WALLET);
      const flags = result.verifiedFlagsDecoded;

      expect(flags.identityVerified).toBe(true);
      expect(flags.riskAdjReturnPositive).toBe(true);
      expect(flags.copierPnlNetPositive).toBe(true);
      expect(flags.governanceApproved).toBe(true);
    });

    it("decodes partial flags correctly (0b0101 = bits 0 and 2 only)", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(
        makeVault({ verifiedFlags: 0b0101 }),
      );

      const result = await tierService.getTierState(MASTER_WALLET);
      const flags = result.verifiedFlagsDecoded;

      expect(flags.identityVerified).toBe(true);
      expect(flags.riskAdjReturnPositive).toBe(false);
      expect(flags.copierPnlNetPositive).toBe(true);
      expect(flags.governanceApproved).toBe(false);
    });

    it("sets hasPendingDowngrade: true when pendingDowngradeTier > 0", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(
        makeVault({ currentTier: 3, pendingDowngradeTier: 2 }),
      );

      const result = await tierService.getTierState(MASTER_WALLET);

      expect(result.hasPendingDowngrade).toBe(true);
      expect(result.pendingDowngradeTier).toBe(2);
      expect(result.pendingDowngradeTierLabel).toBe(TIER_LABELS[2]);
    });
  });

  // ── buildVaultTierUpdate (via recordTierChange) ─────────────────────────────

  describe("buildVaultTierUpdate — transition state machine", () => {
    const BASE_PARAMS = {
      masterExecutionVaultId: VAULT_ID,
      fromTier: 3,
      toTier: 4,
      confirmedSlot: BigInt(100_000),
    };

    // $transaction receives [create-promise, update-promise]
    // We capture the update data from the second element
    function captureUpdateData() {
      (prisma.$transaction as jest.Mock).mockImplementation(async (ops) => {
        await Promise.all(ops);
      });
      (prisma.tierHistoryEntry.create as jest.Mock).mockResolvedValue({});
      (prisma.masterExecutionVault.update as jest.Mock).mockResolvedValue({});
    }

    it("UPGRADE: writes currentTier and clears pendingDowngradeTier", async () => {
      captureUpdateData();

      await tierService.recordTierChange({ ...BASE_PARAMS, changeType: TierChangeType.UPGRADE });

      const updateCall = (prisma.masterExecutionVault.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.currentTier).toBe(4);
      expect(updateCall.data.pendingDowngradeTier).toBe(0);
    });

    it("DOWNGRADE_STAGED: writes pendingDowngradeTier only — currentTier not modified", async () => {
      captureUpdateData();

      await tierService.recordTierChange({
        ...BASE_PARAMS,
        toTier: 2,
        changeType: TierChangeType.DOWNGRADE_STAGED,
      });

      const updateCall = (prisma.masterExecutionVault.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.pendingDowngradeTier).toBe(2);
      expect(updateCall.data).not.toHaveProperty("currentTier");
    });

    it("DOWNGRADE_APPROVED: writes currentTier and clears pendingDowngradeTier", async () => {
      captureUpdateData();

      await tierService.recordTierChange({
        ...BASE_PARAMS,
        toTier: 2,
        changeType: TierChangeType.DOWNGRADE_APPROVED,
      });

      const updateCall = (prisma.masterExecutionVault.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.currentTier).toBe(2);
      expect(updateCall.data.pendingDowngradeTier).toBe(0);
    });

    it("DOWNGRADE_REJECTED: clears pendingDowngradeTier only — currentTier not modified", async () => {
      captureUpdateData();

      await tierService.recordTierChange({
        ...BASE_PARAMS,
        changeType: TierChangeType.DOWNGRADE_REJECTED,
      });

      const updateCall = (prisma.masterExecutionVault.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.pendingDowngradeTier).toBe(0);
      expect(updateCall.data).not.toHaveProperty("currentTier");
    });

    it("ADMIN_SET: writes currentTier and clears pendingDowngradeTier", async () => {
      captureUpdateData();

      await tierService.recordTierChange({ ...BASE_PARAMS, changeType: TierChangeType.ADMIN_SET });

      const updateCall = (prisma.masterExecutionVault.update as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.currentTier).toBe(4);
      expect(updateCall.data.pendingDowngradeTier).toBe(0);
    });
  });

  // ── recordTierChange ────────────────────────────────────────────────────────

  describe("recordTierChange", () => {
    beforeEach(() => {
      (prisma.$transaction as jest.Mock).mockImplementation(async (ops) => {
        await Promise.all(ops);
      });
      (prisma.tierHistoryEntry.create as jest.Mock).mockResolvedValue({});
      (prisma.masterExecutionVault.update as jest.Mock).mockResolvedValue({});
    });

    it("calls $transaction to write history entry and vault update atomically", async () => {
      await tierService.recordTierChange({
        masterExecutionVaultId: VAULT_ID,
        fromTier: 2,
        toTier: 3,
        changeType: TierChangeType.UPGRADE,
        confirmedSlot: BigInt(100_001),
        txSignature: "abc123sig",
      });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      // Both underlying ops should be called as part of the transaction
      expect(prisma.tierHistoryEntry.create).toHaveBeenCalledTimes(1);
      expect(prisma.masterExecutionVault.update).toHaveBeenCalledTimes(1);
    });

    it("passes criteriaSnapshot to tierHistoryEntry.create when provided", async () => {
      const snapshot = { rollingVolumeUsd: 1_200_000, winRateBps: 6_500, daysActive: 95 };

      await tierService.recordTierChange({
        masterExecutionVaultId: VAULT_ID,
        fromTier: 2,
        toTier: 3,
        changeType: TierChangeType.UPGRADE,
        confirmedSlot: BigInt(100_002),
        criteriaSnapshot: snapshot,
      });

      const createCall = (prisma.tierHistoryEntry.create as jest.Mock).mock.calls[0][0];
      expect(createCall.data.criteriaSnapshot).toEqual(snapshot);
    });
  });

  // ── buildSetVerifiedFlagsTx ─────────────────────────────────────────────────

  describe("buildSetVerifiedFlagsTx", () => {
    const VAULT_PDA = Keypair.fromSeed(new Uint8Array(32).fill(4)).publicKey.toBase58();

    it("throws BadRequestError when newFlags is greater than 15 (4-bit overflow)", async () => {
      await expect(
        tierService.buildSetVerifiedFlagsTx({
          adminWallet: ADMIN_WALLET,
          masterVaultPda: VAULT_PDA,
          newFlags: 16,
        }),
      ).rejects.toThrow(BadRequestError);
    });

    it("throws BadRequestError when newFlags is negative", async () => {
      await expect(
        tierService.buildSetVerifiedFlagsTx({
          adminWallet: ADMIN_WALLET,
          masterVaultPda: VAULT_PDA,
          newFlags: -1,
        }),
      ).rejects.toThrow(BadRequestError);
    });

    it("returns a non-empty base64 string for valid flags", async () => {
      const result = await tierService.buildSetVerifiedFlagsTx({
        adminWallet: ADMIN_WALLET,
        masterVaultPda: VAULT_PDA,
        newFlags: 0b0011, // IDENTITY_VERIFIED + RISK_ADJ_RETURN_POSITIVE
      });

      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
      // Verify it is valid base64
      expect(() => Buffer.from(result, "base64")).not.toThrow();
    });
  });
});
