// backend/tests/services/RiskService.test.ts

import { PublicKey, Transaction } from "@solana/web3.js";
import { riskService } from "../../src/services/RiskService";
import solanaService from "../../src/services/SolanaService";
import { copierVaultService } from "../../src/services/CopierVaultService";
import { fetchPythPrice } from "../../src/utils/orcale";
import { NotFoundError } from "../../src/utils/errors/ApiError";
import { BN } from "@coral-xyz/anchor";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("../../src/config/logger", () => ({
  __esModule: true,
  default: {
    child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
  },
}));

jest.mock("../../src/services/SolanaService", () => ({
  __esModule: true,
  default: {
    getConnection: jest.fn().mockReturnValue({
      getLatestBlockhash: jest.fn().mockResolvedValue({ blockhash: "mock-blockhash" }),
    }),
    getProgram: jest.fn().mockReturnValue({
      methods: {
        updateRiskParams: jest.fn().mockReturnValue({
          accountsPartial: jest.fn().mockReturnThis(),
          instruction: jest.fn().mockResolvedValue({}),
        }),
        pauseCopying: jest.fn().mockReturnValue({
          accountsPartial: jest.fn().mockReturnThis(),
          instruction: jest.fn().mockResolvedValue({}),
        }),
        resumeCopying: jest.fn().mockReturnValue({
          accountsPartial: jest.fn().mockReturnThis(),
          instruction: jest.fn().mockResolvedValue({}),
        }),
      },
      account: {
        riskConfig: {
          fetch: jest.fn(),
        },
      },
    }),
    getRiskConfigPDA: jest.fn().mockResolvedValue([new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu"), 255]),
    getCopierVaultAccount: jest.fn(),
  },
}));

jest.mock("../../src/services/CopierVaultService", () => ({
  copierVaultService: {
    getCopierVaultByPDA: jest.fn(),
    syncCopierVaultFromChain: jest.fn(),
  },
}));

jest.mock("../../src/utils/orcale", () => ({
  fetchPythPrice: jest.fn(),
}));

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("RiskService", () => {
  const MOCK_VAULT_PDA = "CX74tpsYRcsmGvoaEgiP2qtZ6urC6zy8mnRFqQEusYjr";
  const MOCK_COPIER_WALLET = "mBKqcnGotbsSb5vNrdyhzZ5EhqZdids9QYiTRckvi7v";

  describe("buildUpdateRiskParamsTx", () => {
    it("builds a transaction successfully", async () => {
      const tx = await riskService.buildUpdateRiskParamsTx({
        vaultPda: MOCK_VAULT_PDA,
        copierWallet: MOCK_COPIER_WALLET,
        stopLossTriggerBps: 500,
        stopLossSellBps: 100,
        dailyLossLimitBps: 1000,
      });

      expect(tx).toBeInstanceOf(Transaction);
      expect(tx.recentBlockhash).toBe("mock-blockhash");
    });
  });

  describe("getRiskMetrics", () => {
    it("throws NotFoundError if vault is not in DB", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue(null);

      await expect(riskService.getRiskMetrics(MOCK_VAULT_PDA)).rejects.toThrow(NotFoundError);
    });

    it("computes metrics correctly", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue({ id: "vault-id" });
      (solanaService.getCopierVaultAccount as jest.Mock).mockResolvedValue({
        balance: new BN(950),
        totalDeposited: new BN(1000),
        highWaterMark: new BN(1100),
        dailyLossStartBalance: new BN(1000),
        stopLossTriggered: false,
        dailyLossLimitBps: 1000,
        isPaused: false,
        currentPosition: { state: { closed: {} }, size: new BN(0) },
        riskParams: { maxLossPct: 10, maxTradeSizePct: 20, maxDrawdownPct: 30 },
        stopLossTriggerBps: 500,
        stopLossSellBps: 100,
      });

      const metrics = await riskService.getRiskMetrics(MOCK_VAULT_PDA);

      expect(metrics.pnlPct).toBe(-5);
      expect(metrics.drawdownFromPeakPct).toBeCloseTo(13.636, 2);
      expect(metrics.dailyLossRatePct).toBe(5);
      expect(metrics.breaches.dailyLossLimitBreached).toBe(false);
    });
  });
});
