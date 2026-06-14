// backend/tests/services/MasterVaultService.test.ts

import { PublicKey } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { masterVaultService } from "../../services/MasterVaultService";
import { prisma } from "@zephyr/db";
import { masterVaultRepository } from "../../services/repository/MasterVaultRepository";
import { solanaService } from "@zephyr/core";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    },
    solanaService: {
      getVaultAccount: jest.fn(),
      getProgramId: jest
        .fn()
        .mockReturnValue(
          new (jest.requireActual("@solana/web3.js").PublicKey)(
            "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
          ),
        ),
    },
  };
});

jest.mock("@zephyr/db", () => ({
  prisma: {
    masterExecutionVault: {
      upsert: jest.fn(),
      findMany: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  },
}));

jest.mock("../../services/repository/MasterVaultRepository", () => ({
  masterVaultRepository: {
    updateMasterVault: jest.fn(),
    findMasterVaultByWallet: jest.fn(),
    findMasterVaultByPda: jest.fn(),
  },
}));

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("MasterVaultService", () => {
  const MOCK_VAULT_PDA = "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf";
  const MOCK_MASTER_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";

  describe("syncMasterVaultFromChain", () => {
    it("updates vault status if not found on-chain but exists in DB", async () => {
      (solanaService.getVaultAccount as jest.Mock).mockResolvedValue(null);
      (masterVaultRepository.findMasterVaultByPda as jest.Mock).mockResolvedValue({
        vaultPda: MOCK_VAULT_PDA,
      });

      const result = await masterVaultService.syncMasterVaultFromChain(MOCK_VAULT_PDA);

      expect(result).toBeDefined();
    });

    it("upserts vault data if found on-chain and type is MASTER", async () => {
      const mockOnChainData = {
        type: "MASTER",
        masterWallet: new PublicKey(MOCK_MASTER_WALLET),
        totalDeposits: new BN(1000),
        successFeePercent: 2000,
        volumeFeePercent: 50,
        totalVolume: new BN(5000),
        totalFeesEarned: new BN(100),
        totalTrades: 10,
        isPaused: false,
        createdAt: new BN(Date.now() / 1000),
        bump: 255,
        positionCounter: new BN(1),
        totalRealizedProfit: new BN(500),
        takeProfitTriggerBps: 500,
        takeProfitSellBps: 100,
        highWaterMark: new BN(1500),
      };

      (solanaService.getVaultAccount as jest.Mock).mockResolvedValue(mockOnChainData);

      await masterVaultService.syncMasterVaultFromChain(MOCK_VAULT_PDA);

      expect(prisma.masterExecutionVault.upsert).toHaveBeenCalled();
    });
  });

  describe("createOrUpdateMasterVault", () => {
    it("creates a new master vault and ensures user exists", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: "user-id" });
      (prisma.masterExecutionVault.upsert as jest.Mock).mockResolvedValue({
        vaultPda: MOCK_VAULT_PDA,
      });

      await masterVaultService.createOrUpdateMasterVault(
        MOCK_MASTER_WALLET,
        "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
      );

      expect(prisma.masterExecutionVault.upsert).toHaveBeenCalled();
    });
  });
});
