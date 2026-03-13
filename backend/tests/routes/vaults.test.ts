// backend/tests/routes/vaults.test.ts

import express, { Application } from "express";
import request from "supertest";
import vaultsRouter from "../../src/routes/vaults";
import { masterVaultService } from "../../src/services/MasterVaultService";
import { copierVaultService } from "../../src/services/CopierVaultService";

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

jest.mock("../../src/services/MasterVaultService", () => ({
  masterVaultService: {
    createOrUpdateMasterVault: jest.fn(),
    getAllActiveMasterVaults: jest.fn(),
    getMasterVaultByWallet: jest.fn(),
    getMasterVaultByPDA: jest.fn(),
  },
}));

jest.mock("../../src/services/CopierVaultService", () => ({
  copierVaultService: {
    createCopierVault: jest.fn(),
    getCopierVaultsForCopier: jest.fn(),
    getCopierVaultByPDA: jest.fn(),
    updateRiskParams: jest.fn(),
    syncCopierVaultFromChain: jest.fn(),
  },
}));

// ─── App setup ────────────────────────────────────────────────────────────────

function buildApp(): Application {
  const app = express();
  app.use(express.json());
  app.use("/api/vaults", vaultsRouter);
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.statusCode ?? 500).json({ success: false, message: err.message });
  });
  return app;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Vaults Routes", () => {
  let app: Application;
  const MOCK_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";

  beforeAll(() => {
    app = buildApp();
  });

  describe("POST /api/vaults/master_vault", () => {
    it("returns 201 on success", async () => {
      (masterVaultService.createOrUpdateMasterVault as jest.Mock).mockResolvedValue({
        id: "vault-1",
        masterWallet: MOCK_WALLET,
      });

      const res = await request(app)
        .post("/api/vaults/master_vault")
        .send({ masterWallet: MOCK_WALLET });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
    });

    it("returns 403 if wallet does not match authenticated user", async () => {
      const res = await request(app)
        .post("/api/vaults/master_vault")
        .send({ masterWallet: "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf" });

      expect(res.status).toBe(403);
    });
  });

  describe("GET /api/vaults/master/:masterWallet", () => {
    it("returns 200 with vault data", async () => {
      (masterVaultService.getMasterVaultByWallet as jest.Mock).mockResolvedValue({
        id: "vault-1",
        masterWallet: MOCK_WALLET,
      });

      const res = await request(app).get(`/api/vaults/master/${MOCK_WALLET}`);

      expect(res.status).toBe(200);
      expect(res.body.data.masterWallet).toBe(MOCK_WALLET);
    });
  });
});
