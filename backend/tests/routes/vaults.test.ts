// backend/tests/routes/vaults.test.ts

import express, { Application } from "express";
import request from "supertest";
import vaultsRouter from "../../src/routes/vaults";
import { masterVaultService } from "../../src/services/MasterVaultService";
import { copierVaultService } from "../../src/services/CopierVaultService";
import { NotFoundError } from "../../src/utils/errors/ApiError";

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

// ─── Deterministic test addresses ────────────────────────────────────────────

const MOCK_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";
const OTHER_WALLET = "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf";
const VAULT_PDA = "CX74tpsYRcsmGvoaEgiP2qtZ6urC6zy8mnRFqQEusYjr";
const COPIER_WALLET = "mBKqcnGotbsSb5vNrdyhzZ5EhqZdids9QYiTRckvi7v";

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Vaults Routes", () => {
  let app: Application;

  beforeAll(() => {
    app = buildApp();
  });

  // ── POST /master_vault ───────────────────────────────────────────────────────

  describe("POST /api/vaults/master_vault", () => {
    it("201 — creates or updates a master vault", async () => {
      (masterVaultService.createOrUpdateMasterVault as jest.Mock).mockResolvedValue({
        id: "vault-1",
        masterWallet: MOCK_WALLET,
        vaultPda: VAULT_PDA,
      });

      const res = await request(app)
        .post("/api/vaults/master_vault")
        .send({ masterWallet: MOCK_WALLET });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(masterVaultService.createOrUpdateMasterVault).toHaveBeenCalledWith(MOCK_WALLET);
    });

    it("403 — rejects when authenticated wallet does not match masterWallet", async () => {
      const res = await request(app)
        .post("/api/vaults/master_vault")
        .send({ masterWallet: OTHER_WALLET });

      expect(res.status).toBe(403);
    });

    it("400 — rejects an invalid Solana public key", async () => {
      const res = await request(app)
        .post("/api/vaults/master_vault")
        .send({ masterWallet: "not-a-pubkey" });

      expect(res.status).toBe(400);
    });
  });

  // ── GET /master_vault ────────────────────────────────────────────────────────

  describe("GET /api/vaults/master_vault", () => {
    it("200 — returns all active master vaults", async () => {
      (masterVaultService.getAllActiveMasterVaults as jest.Mock).mockResolvedValue([
        { id: "v1", masterWallet: MOCK_WALLET },
        { id: "v2", masterWallet: OTHER_WALLET },
      ]);

      const res = await request(app).get("/api/vaults/master_vault");

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(2);
    });

    it("200 — returns empty array when no vaults exist", async () => {
      (masterVaultService.getAllActiveMasterVaults as jest.Mock).mockResolvedValue([]);

      const res = await request(app).get("/api/vaults/master_vault");

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(0);
    });
  });

  // ── GET /master/:masterWallet ────────────────────────────────────────────────

  describe("GET /api/vaults/master/:masterWallet", () => {
    it("200 — returns vault by master wallet", async () => {
      (masterVaultService.getMasterVaultByWallet as jest.Mock).mockResolvedValue({
        id: "vault-1",
        masterWallet: MOCK_WALLET,
        vaultPda: VAULT_PDA,
      });

      const res = await request(app).get(`/api/vaults/master/${MOCK_WALLET}`);

      expect(res.status).toBe(200);
      expect(res.body.data.masterWallet).toBe(MOCK_WALLET);
    });

    it("404 — returns 404 when vault is not found", async () => {
      (masterVaultService.getMasterVaultByWallet as jest.Mock).mockResolvedValue(null);

      const res = await request(app).get(`/api/vaults/master/${MOCK_WALLET}`);

      expect(res.status).toBe(404);
    });
  });

  // ── POST /copier_vault ───────────────────────────────────────────────────────

  describe("POST /api/vaults/copier_vault", () => {
    const RISK_PARAMS = { maxLossPct: 20, maxTradeSizePct: 10, maxDrawdownPct: 15 };

    it("201 — creates a copier vault", async () => {
      (copierVaultService.createCopierVault as jest.Mock).mockResolvedValue({
        id: "copier-1",
        vaultPda: VAULT_PDA,
        copierWallet: MOCK_WALLET,
      });

      const res = await request(app)
        .post("/api/vaults/copier_vault")
        .send({ masterWallet: OTHER_WALLET, riskParams: RISK_PARAMS });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(copierVaultService.createCopierVault).toHaveBeenCalledWith(
        MOCK_WALLET,
        OTHER_WALLET,
        RISK_PARAMS,
        undefined,
      );
    });

    it("201 — accepts an optional customName", async () => {
      (copierVaultService.createCopierVault as jest.Mock).mockResolvedValue({
        id: "copier-1",
        vaultPda: VAULT_PDA,
        copierWallet: MOCK_WALLET,
        customName: "My Vault",
      });

      const res = await request(app)
        .post("/api/vaults/copier_vault")
        .send({ masterWallet: OTHER_WALLET, riskParams: RISK_PARAMS, customName: "My Vault" });

      expect(res.status).toBe(201);
      expect(copierVaultService.createCopierVault).toHaveBeenCalledWith(
        MOCK_WALLET,
        OTHER_WALLET,
        RISK_PARAMS,
        "My Vault",
      );
    });

    it("400 — rejects when riskParams are missing", async () => {
      const res = await request(app)
        .post("/api/vaults/copier_vault")
        .send({ masterWallet: OTHER_WALLET });

      expect(res.status).toBe(400);
    });

    it("400 — rejects when maxLossPct is out of range (>100)", async () => {
      const res = await request(app)
        .post("/api/vaults/copier_vault")
        .send({
          masterWallet: OTHER_WALLET,
          riskParams: { maxLossPct: 150, maxTradeSizePct: 10, maxDrawdownPct: 15 },
        });

      expect(res.status).toBe(400);
    });
  });

  // ── GET /copier/:copierWallet ────────────────────────────────────────────────

  describe("GET /api/vaults/copier/:copierWallet", () => {
    it("200 — returns all copier vaults for a wallet", async () => {
      (copierVaultService.getCopierVaultsForCopier as jest.Mock).mockResolvedValue([
        { id: "cv-1", vaultPda: VAULT_PDA, copierWallet: COPIER_WALLET },
      ]);

      const res = await request(app).get(`/api/vaults/copier/${COPIER_WALLET}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(1);
    });

    it("200 — returns empty array when copier has no vaults", async () => {
      (copierVaultService.getCopierVaultsForCopier as jest.Mock).mockResolvedValue([]);

      const res = await request(app).get(`/api/vaults/copier/${COPIER_WALLET}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(0);
    });
  });

  // ── PUT /copier/:address/risk-params ─────────────────────────────────────────

  describe("PUT /api/vaults/copier/:address/risk-params", () => {
    it("200 — updates risk params for the vault owner", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue({
        vaultPda: VAULT_PDA,
        copierWallet: MOCK_WALLET,
      });
      (copierVaultService.updateRiskParams as jest.Mock).mockResolvedValue({
        vaultPda: VAULT_PDA,
        maxLossPct: 25,
      });

      const res = await request(app)
        .put(`/api/vaults/copier/${VAULT_PDA}/risk-params`)
        .send({ maxLossPct: 25, maxTradeSizePct: 15 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it("403 — returns 403 when authenticated user does not own the vault", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue({
        vaultPda: VAULT_PDA,
        copierWallet: OTHER_WALLET,
      });

      const res = await request(app)
        .put(`/api/vaults/copier/${VAULT_PDA}/risk-params`)
        .send({ maxLossPct: 25 });

      expect(res.status).toBe(403);
    });

    it("404 — returns 404 when vault does not exist", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue(null);

      const res = await request(app)
        .put(`/api/vaults/copier/${VAULT_PDA}/risk-params`)
        .send({ maxLossPct: 25 });

      expect(res.status).toBe(404);
    });
  });

  // ── POST /copier/:address/pause ──────────────────────────────────────────────

  describe("POST /api/vaults/copier/:address/pause", () => {
    it("200 — syncs vault state from chain on pause", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue({
        vaultPda: VAULT_PDA,
        copierWallet: MOCK_WALLET,
      });
      (copierVaultService.syncCopierVaultFromChain as jest.Mock).mockResolvedValue({
        vaultPda: VAULT_PDA,
        isPaused: true,
      });

      const res = await request(app).post(`/api/vaults/copier/${VAULT_PDA}/pause`);

      expect(res.status).toBe(200);
      expect(copierVaultService.syncCopierVaultFromChain).toHaveBeenCalledWith(VAULT_PDA);
    });

    it("404 — returns 404 when vault is not found", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue(null);

      const res = await request(app).post(`/api/vaults/copier/${VAULT_PDA}/pause`);

      expect(res.status).toBe(404);
    });

    it("403 — returns 403 when user does not own the vault", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue({
        vaultPda: VAULT_PDA,
        copierWallet: OTHER_WALLET,
      });

      const res = await request(app).post(`/api/vaults/copier/${VAULT_PDA}/pause`);

      expect(res.status).toBe(403);
    });
  });

  // ── POST /copier/:address/resume ─────────────────────────────────────────────

  describe("POST /api/vaults/copier/:address/resume", () => {
    it("200 — syncs vault state from chain on resume", async () => {
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue({
        vaultPda: VAULT_PDA,
        copierWallet: MOCK_WALLET,
      });
      (copierVaultService.syncCopierVaultFromChain as jest.Mock).mockResolvedValue({
        vaultPda: VAULT_PDA,
        isPaused: false,
      });

      const res = await request(app).post(`/api/vaults/copier/${VAULT_PDA}/resume`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  // ── GET /:address ────────────────────────────────────────────────────────────

  describe("GET /api/vaults/:address", () => {
    it("200 — returns master vault type when address belongs to a master vault", async () => {
      (masterVaultService.getMasterVaultByPDA as jest.Mock).mockResolvedValue({
        id: "mv-1",
        vaultPda: VAULT_PDA,
        masterWallet: MOCK_WALLET,
      });

      const res = await request(app).get(`/api/vaults/${VAULT_PDA}`);

      expect(res.status).toBe(200);
      expect(res.body.vaultType).toBe("master");
      expect(res.body.data.vaultPda).toBe(VAULT_PDA);
    });

    it("200 — falls back to copier vault when master lookup returns null", async () => {
      (masterVaultService.getMasterVaultByPDA as jest.Mock).mockResolvedValue(null);
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue({
        id: "cv-1",
        vaultPda: VAULT_PDA,
        copierWallet: COPIER_WALLET,
      });

      const res = await request(app).get(`/api/vaults/${VAULT_PDA}`);

      expect(res.status).toBe(200);
      expect(res.body.vaultType).toBe("copier");
    });

    it("404 — returns 404 when address is not a known vault", async () => {
      (masterVaultService.getMasterVaultByPDA as jest.Mock).mockResolvedValue(null);
      (copierVaultService.getCopierVaultByPDA as jest.Mock).mockResolvedValue(null);

      const res = await request(app).get(`/api/vaults/${VAULT_PDA}`);

      expect(res.status).toBe(404);
    });

    it("400 — returns 400 for an invalid vault address", async () => {
      const res = await request(app).get("/api/vaults/not-a-valid-pubkey");

      expect(res.status).toBe(400);
    });
  });
});
