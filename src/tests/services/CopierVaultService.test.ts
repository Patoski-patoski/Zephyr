// backend/tests/services/CopierVaultService.test.ts

import { PublicKey } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { copierVaultService } from "../../services/CopierVaultService";
import { prisma } from "@zephyr/db";
import { copierVaultRepository } from "../../services/repository/CopierVaultRepository";
import { masterVaultService } from "../../services/MasterVaultService";
import { solanaService } from "@zephyr/core";
import { NotFoundError, BadRequestError } from "@zephyr/core";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        debug: jest.fn(),
      }),
    },
    solanaService: {
      getConnection: jest.fn().mockReturnValue({}),
      getProgramId: jest
        .fn()
        .mockReturnValue(new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu")),
      getVaultPDA: jest
        .fn()
        .mockReturnValue([new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu"), 255]),
    },
  };
});

jest.mock("@zephyr/db", () => ({
  prisma: {
    copierVault: {
      upsert: jest.fn(),
      create: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  },
}));

jest.mock("../../services/repository/CopierVaultRepository", () => ({
  copierVaultRepository: {
    updateCopierVault: jest.fn(),
    findCopierVaultByPda: jest.fn(),
    findCopierVaultsByMasterVault: jest.fn(),
    findCopierVaultsByCopierWallet: jest.fn(),
  },
}));

jest.mock("../../services/MasterVaultService", () => ({
  masterVaultService: {
    getMasterVaultByWallet: jest.fn(),
    getMasterVaultByPDA: jest.fn(),
  },
}));

jest.mock("@zephyr/core", () => ({
  ...jest.requireActual("@zephyr/core"),
  solanaService: {
    getCopierVaultAccount: jest.fn(),
    getProgramId: jest
      .fn()
      .mockReturnValue(new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu")),
    getVaultPDA: jest.fn(),
  },
}));

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("CopierVaultService", () => {
  const MOCK_VAULT_PDA = "CX74tpsYRcsmGvoaEgiP2qtZ6urC6zy8mnRFqQEusYjr";
  const MOCK_MASTER_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";
  const MOCK_COPIER_WALLET = "mBKqcnGotbsSb5vNrdyhzZ5EhqZdids9QYiTRckvi7v";

  describe("syncCopierVaultFromChain", () => {
    it("updates vault to isPaused: true if not found on-chain", async () => {
      (solanaService.getCopierVaultAccount as jest.Mock).mockResolvedValue(null);

      await copierVaultService.syncCopierVaultFromChain(MOCK_VAULT_PDA);

      expect(copierVaultRepository.updateCopierVault).toHaveBeenCalledWith(MOCK_VAULT_PDA, {
        isPaused: true,
      });
    });

    it("upserts vault data if found on-chain", async () => {
      const mockOnChainData = {
        copier: new PublicKey(MOCK_COPIER_WALLET),
        masterVault: new PublicKey(MOCK_MASTER_WALLET), // Should be Master Vault PDA actually, but for simplicity...
        balance: new BN(1000),
        totalDeposited: new BN(1000),
        riskParams: { maxLossPct: 10, maxTradeSizePct: 20, maxDrawdownPct: 30 },
        stats: {
          peakBalance: new BN(1100),
          totalTrades: 5,
          winningTrades: 3,
          feesOwed: new BN(10),
          copyCount: 1,
          allocationPercentage: 100,
        },
        isPaused: false,
        createdAt: new BN(Date.now() / 1000),
        bump: 254,
        lastSyncedPositionId: new BN(0),
        takeProfitTriggerBps: 0,
        takeProfitSellBps: 0,
        copyActive: true,
        allowReentryAfterFullExit: false,
        totalRealizedProfit: new BN(0),
        highWaterMark: new BN(1100),
        dailyLossLimitBps: 0,
        stopLossTriggerBps: 0,
        stopLossSellBps: 0,
        stopLossTriggered: false,
        dailyLossStartBalance: new BN(1000),
        lastDayReset: new BN(Date.now() / 1000),
      };

      (solanaService.getCopierVaultAccount as jest.Mock).mockResolvedValue(mockOnChainData);
      (masterVaultService.getMasterVaultByWallet as jest.Mock).mockResolvedValue({
        id: "master-id",
      });

      await copierVaultService.syncCopierVaultFromChain(MOCK_VAULT_PDA);

      expect(prisma.copierVault.upsert).toHaveBeenCalled();
    });
  });

  describe("createCopierVault", () => {
    it("throws NotFoundError if master vault does not exist", async () => {
      (masterVaultService.getMasterVaultByWallet as jest.Mock).mockResolvedValue(null);

      await expect(
        copierVaultService.createCopierVault(MOCK_COPIER_WALLET, MOCK_MASTER_WALLET, {
          maxLossPct: 10,
          maxTradeSizePct: 20,
          maxDrawdownPct: 30,
        }),
      ).rejects.toThrow(NotFoundError);
    });

    it("throws BadRequestError if copier tries to follow themselves", async () => {
      (masterVaultService.getMasterVaultByWallet as jest.Mock).mockResolvedValue({
        id: "master-id",
      });

      await expect(
        copierVaultService.createCopierVault(MOCK_MASTER_WALLET, MOCK_MASTER_WALLET, {
          maxLossPct: 10,
          maxTradeSizePct: 20,
          maxDrawdownPct: 30,
        }),
      ).rejects.toThrow(BadRequestError);
    });

    it("creates a new copier vault and ensures user exists", async () => {
      (masterVaultService.getMasterVaultByWallet as jest.Mock).mockResolvedValue({
        id: "master-id",
        vaultPda: "master-pda",
        programId: "prog-id",
      });
      (solanaService.getVaultPDA as jest.Mock).mockReturnValue([
        new PublicKey(MOCK_VAULT_PDA),
        255,
      ]);
      (copierVaultRepository.findCopierVaultByPda as jest.Mock).mockResolvedValue(null);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: "user-id" });

      await copierVaultService.createCopierVault(MOCK_COPIER_WALLET, MOCK_MASTER_WALLET, {
        maxLossPct: 10,
        maxTradeSizePct: 20,
        maxDrawdownPct: 30,
      });

      expect(prisma.copierVault.create).toHaveBeenCalled();
    });
  });
});
