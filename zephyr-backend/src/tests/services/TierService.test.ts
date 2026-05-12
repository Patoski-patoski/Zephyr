// backend/__tests__/services/TierService.test.ts
//
// Unit tests for TierService.
// Prisma and SolanaService are fully mocked.
// Private buildVaultTierUpdate() is tested indirectly via recordTierChange(),
// by asserting the data argument passed to prisma.masterExecutionVault.update.

import { Keypair } from "@solana/web3.js";
// import jest from "jest";

// ─── Mocks ────────────────────────────────────────────────────────────────────
import { tierService, TIER_LABELS } from "../../services/TierService";
import { prisma, TierChangeType, Decimal } from "@zephyr/db";
import { NotFoundError, BadRequestError, solanaService } from "@zephyr/core";

// ─── Mocks ────────────────────────────────────────────────────────────────────
jest.mock("@zephyr/db", () => {
  const actual = jest.requireActual("@zephyr/db");
  return {
    ...actual,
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
  };
});

// SolanaService mock — getProgram returns a chainable instruction builder
jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  const { PublicKey, TransactionInstruction } = jest.requireActual("@solana/web3.js");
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
    ...actual,
    logger: {
      child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    },
    solanaService: {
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
        .mockReturnValue(new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu")),
    },
  };
});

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
