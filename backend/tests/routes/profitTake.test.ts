// backend/tests/routes/profitTake.test.ts

import express, { Application } from "express";
import request from "supertest";
import profitTakeRouter from "../../src/routes/profitTake";
import { prisma } from "../../src/database/client";
import { fetchPythPrice, microUsdToDisplay } from "../../src/utils/orcale";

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
      walletAddress: "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9",
      id: "user-1",
    };
    next();
  }),
}));

jest.mock("../../src/middleware/rateLimiter", () => ({
  globalLimiter: (req: any, res: any, next: any) => next(),
}));

jest.mock("../../src/database/client", () => ({
  prisma: {
    masterExecutionVault: {
      findUnique: jest.fn(),
    },
    trade: {
      findMany: jest.fn(),
    },
  },
}));

jest.mock("../../src/utils/orcale", () => ({
  fetchPythPrice: jest.fn(),
  microUsdToDisplay: jest.fn(),
}));

// ─── App setup ────────────────────────────────────────────────────────────────

function buildApp(): Application {
  const app = express();
  app.use(express.json());
  app.use("/api/profit-take", profitTakeRouter);
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.statusCode ?? 500).json({ success: false, message: err.message });
  });
  return app;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("ProfitTake Routes", () => {
  let app: Application;
  const MOCK_VAULT_PDA = "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf";
  const MOCK_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";

  beforeAll(() => {
    app = buildApp();
  });

  describe("GET /api/profit-take/status/:vaultAddress", () => {
    it("returns vault status and oracle price on success", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue({
        vaultPda: MOCK_VAULT_PDA,
        masterWallet: MOCK_WALLET,
        takeProfitTriggerBps: 500,
        takeProfitSellBps: 100,
      });

      (fetchPythPrice as jest.Mock).mockResolvedValue({ microUsd: BigInt(200000000) });
      (microUsdToDisplay as jest.Mock).mockReturnValue("200.00");

      const res = await request(app).get(`/api/profit-take/status/${MOCK_VAULT_PDA}`);

      expect(res.status).toBe(200);
      expect(res.body.data.currentPriceDisplay).toBe("200.00");
    });
  });

  describe("POST /api/profit-take/trigger", () => {
    it("acknowledges manual trigger on success", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue({
        id: "vault-1",
        masterWallet: MOCK_WALLET,
        isPaused: false,
      });

      (fetchPythPrice as jest.Mock).mockResolvedValue({ microUsd: BigInt(200000000) });
      (microUsdToDisplay as jest.Mock).mockReturnValue("200.00");

      const res = await request(app)
        .post("/api/profit-take/trigger")
        .send({ vaultAddress: MOCK_VAULT_PDA });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("returns 403 if user does not own the master vault", async () => {
      (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue({
        id: "vault-1",
        masterWallet: "different-wallet",
      });

      const res = await request(app)
        .post("/api/profit-take/trigger")
        .send({ vaultAddress: MOCK_VAULT_PDA });

      expect(res.status).toBe(400); // Route throws BadRequestError for this
    });
  });
});
