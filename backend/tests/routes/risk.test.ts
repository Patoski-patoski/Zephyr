// backend/tests/routes/risk.test.ts

import express, { Application } from "express";
import request from "supertest";
import riskRouter from "../../src/routes/risk";
import { riskService } from "../../src/services/RiskService";
import { copierVaultService } from "../../src/services/CopierVaultService";
import { Transaction, PublicKey } from "@solana/web3.js";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("../../src/config/logger", () => ({
  __esModule: true,
  default: {
    child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
  },
}));

jest.mock("../../src/middleware/auth", () => ({
  authenticate: jest.fn((req: any, _res: any, next: any) => {
    req.user = {
      walletAddress: "mBKqcnGotbsSb5vNrdyhzZ5EhqZdids9QYiTRckvi7v",
      id: "user-copier",
    };
    next();
  }),
}));

jest.mock("../../src/services/RiskService", () => ({
  riskService: {
    buildUpdateRiskParamsTx: jest.fn(),
    buildPauseCopyingTx: jest.fn(),
    buildResumeCopyingTx: jest.fn(),
    getRiskMetrics: jest.fn(),
    getProtocolRiskConfig: jest.fn(),
  },
}));

jest.mock("../../src/services/CopierVaultService", () => ({
  copierVaultService: {
    getCopierVaultByPDA: jest.fn(),
  },
}));

// ─── App setup ────────────────────────────────────────────────────────────────

function buildApp(): Application {
  const app = express();
  app.use(express.json());
  app.use("/api/risk", riskRouter);
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.statusCode ?? 500).json({ success: false, message: err.message });
  });
  return app;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Risk Routes", () => {
  let app: Application;
  const MOCK_COPIER_WALLET = "mBKqcnGotbsSb5vNrdyhzZ5EhqZdids9QYiTRckvi7v";
  const MOCK_VAULT_PDA = "CX74tpsYRcsmGvoaEgiP2qtZ6urC6zy8mnRFqQEusYjr";

  beforeAll(() => {
    app = buildApp();
  });

  describe("PUT /api/risk/copier/:address/risk-params", () => {
    it("returns transaction on success", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue({
        vaultPda: MOCK_VAULT_PDA,
        copierWallet: MOCK_COPIER_WALLET,
      });

      const mockTx = new Transaction();
      mockTx.recentBlockhash = "11111111111111111111111111111111";
      mockTx.feePayer = new PublicKey("5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf");
      mockTx.add({
        keys: [],
        programId: new PublicKey("54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu"),
        data: Buffer.from([]),
      });

      (riskService.buildUpdateRiskParamsTx as jest.Mock).mockResolvedValue(mockTx);

      const res = await request(app)
        .put(`/api/risk/copier/${MOCK_VAULT_PDA}/risk-params`)
        .send({
          stopLossTriggerBps: 500,
          stopLossSellBps: 100,
          dailyLossLimitBps: 1000,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.transaction).toBeDefined();
    });

    it("returns 403 if user does not own the vault", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue({
        vaultPda: MOCK_VAULT_PDA,
        copierWallet: "other-wallet",
      });

      const res = await request(app)
        .put(`/api/risk/copier/${MOCK_VAULT_PDA}/risk-params`)
        .send({
          stopLossTriggerBps: 500,
          stopLossSellBps: 100,
          dailyLossLimitBps: 1000,
        });

      expect(res.status).toBe(403);
    });
  });

  describe("GET /api/risk/copier/:address/risk-metrics", () => {
    it("returns metrics successfully", async () => {
      (riskService.getRiskMetrics as jest.Mock).mockResolvedValue({
        vaultAddress: MOCK_VAULT_PDA,
        balance: 1000,
      });

      const res = await request(app).get(`/api/risk/copier/${MOCK_VAULT_PDA}/risk-metrics`);

      expect(res.status).toBe(200);
      expect(res.body.data.balance).toBe(1000);
    });
  });
});
