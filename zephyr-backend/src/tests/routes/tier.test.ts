// backend/__tests__/routes/tier.test.ts
//
// HTTP-level tests for all 7 tier API endpoints.
// TierService, AnalyticsAggregationService, and Prisma are fully mocked.
// authenticate middleware is mocked with a configurable req.user.
// Tests verify status codes, response shapes, and service call arguments.

import express, { Application } from "express";
import request from "supertest";
import { Keypair } from "@solana/web3.js";
import { BadRequestError, NotFoundError } from "@zephyr/core";

// ─── Deterministic test wallets ───────────────────────────────────────────────

const masterKp = Keypair.fromSeed(new Uint8Array(32).fill(1));
const adminKp = Keypair.fromSeed(new Uint8Array(32).fill(2));
const otherKp = Keypair.fromSeed(new Uint8Array(32).fill(3));
const vaultKp = Keypair.fromSeed(new Uint8Array(32).fill(4));

const MASTER_WALLET = masterKp.publicKey.toBase58();
const ADMIN_WALLET = adminKp.publicKey.toBase58();
const OTHER_WALLET = otherKp.publicKey.toBase58();
const VAULT_PDA = vaultKp.publicKey.toBase58();

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    },
  };
});

// Authenticate: mutable so per-test overrides work via mockImplementationOnce
jest.mock("../../middleware/auth", () => ({
  authenticate: jest.fn((req: any, _res: any, next: any) => {
    // Default: authenticated as master wallet
    req.user = {
      walletAddress: MASTER_WALLET,
      id: "user-1",
      displayName: null,
      bio: null,
      avatarUrl: null,
    };
    next();
  }),
}));

jest.mock("../../middleware/rateLimiter", () => ({
  globalLimiter: (_req: any, _res: any, next: any) => next(),
  walletAddressLimiter: (_req: any, _res: any, next: any) => next(),
}));

jest.mock("../../services/TierService", () => ({
  tierService: {
    getTierState: jest.fn(),
    getTierHistory: jest.fn(),
    getPerformanceSnapshots: jest.fn(),
    getProtocolTierConfig: jest.fn(),
    buildSetVerifiedFlagsTx: jest.fn(),
    buildApproveTierDowngradeTx: jest.fn(),
  },
}));

// Mock fetch globally
(global as any).fetch = jest.fn();

jest.mock("@zephyr/db", () => ({
  prisma: {
    masterExecutionVault: {
      findUnique: jest.fn(),
    },
  },
}));

// ─── Imports (after mocks) ────────────────────────────────────────────────────

import tierRouter from "../../routes/tier";
import { tierService } from "../../services/TierService";
import { prisma } from "@zephyr/db";
import { authenticate } from "../../middleware/auth";

// ─── App setup ────────────────────────────────────────────────────────────────

function buildApp(): Application {
  const app = express();
  app.use(express.json());
  app.use("/api/tier", tierRouter);
  // Minimal error handler so ApiErrors produce correct status codes
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.statusCode ?? 500).json({ success: false, message: err.message });
  });
  return app;
}

// ─── Shared fixtures ──────────────────────────────────────────────────────────

const MOCK_VAULT_DB = {
  id: "vault-db-001",
  masterWallet: MASTER_WALLET,
  isPaused: false,
};

const MOCK_TIER_STATE = {
  vaultPda: VAULT_PDA,
  masterWallet: MASTER_WALLET,
  currentTier: 2,
  currentTierLabel: "Rising Trader",
  pendingDowngradeTier: 0,
  pendingDowngradeTierLabel: null,
  hasPendingDowngrade: false,
  tierConfirmedSlot: "99000",
  verifiedFlags: 3,
  verifiedFlagsDecoded: {
    identityVerified: true,
    riskAdjReturnPositive: true,
    copierPnlNetPositive: false,
    governanceApproved: false,
  },
  metrics: {
    daysActive: 65,
    winRateBps: 6000,
    winRatePct: "60.00",
    rollingVolumeUsd: "350000",
    rollingAumUsd: "75000",
    maxDrawdownBps: 1200,
    maxDrawdownPct: "12.00",
    copierRetentionBps: 8000,
    copierRetentionPct: "80.00",
    activeCopiers: 5,
  },
  isPaused: false,
  totalTrades: 200,
  createdAt: new Date("2025-01-01").toISOString(),
};

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("GET /api/tier/masters/:address/tier", () => {
  let app: Application;
  beforeAll(() => {
    app = buildApp();
  });

  it("returns 200 with tier state for a valid vault address", async () => {
    (tierService.getTierState as jest.Mock).mockResolvedValue(MOCK_TIER_STATE);

    const res = await request(app).get(`/api/tier/masters/${MASTER_WALLET}/tier`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.currentTierLabel).toBe("Rising Trader");
    expect(res.body.data.hasPendingDowngrade).toBe(false);
    expect(tierService.getTierState).toHaveBeenCalledWith(MASTER_WALLET);
  });

  it("returns 400 for a non-base58 wallet address", async () => {
    const res = await request(app).get("/api/tier/masters/not-a-pubkey/tier");
    expect(res.status).toBe(400);
  });

  it("returns 404 when service throws NotFoundError", async () => {
    (tierService.getTierState as jest.Mock).mockRejectedValue(
      new NotFoundError("Master vault not found"),
    );

    const res = await request(app).get(`/api/tier/masters/${MASTER_WALLET}/tier`);
    expect(res.status).toBe(404);
    expect(res.body.message).toMatch(/not found/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("GET /api/tier/masters/:address/tier/history", () => {
  let app: Application;
  beforeAll(() => {
    app = buildApp();
  });

  it("returns 200 with history array and count", async () => {
    const mockHistory = [
      {
        id: "h1",
        fromTier: 1,
        toTier: 2,
        changeType: "UPGRADE",
        confirmedSlot: "98000",
        createdAt: new Date().toISOString(),
      },
    ];
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(MOCK_VAULT_DB);
    (tierService.getTierHistory as jest.Mock).mockResolvedValue(mockHistory);

    const res = await request(app).get(`/api/tier/masters/${MASTER_WALLET}/tier/history`);

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.data).toHaveLength(1);
  });

  it("passes the ?limit query param to getTierHistory", async () => {
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(MOCK_VAULT_DB);
    (tierService.getTierHistory as jest.Mock).mockResolvedValue([]);

    await request(app).get(`/api/tier/masters/${MASTER_WALLET}/tier/history?limit=10`);

    expect(tierService.getTierHistory).toHaveBeenCalledWith(MOCK_VAULT_DB.id, 10);
  });

  it("defaults to limit=50 when no query param provided", async () => {
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(MOCK_VAULT_DB);
    (tierService.getTierHistory as jest.Mock).mockResolvedValue([]);

    await request(app).get(`/api/tier/masters/${MASTER_WALLET}/tier/history`);

    expect(tierService.getTierHistory).toHaveBeenCalledWith(MOCK_VAULT_DB.id, 50);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("GET /api/tier/masters/:address/performance", () => {
  let app: Application;
  beforeAll(() => {
    app = buildApp();
  });

  it("returns 200 with snapshots array and days param echoed", async () => {
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(MOCK_VAULT_DB);
    (tierService.getPerformanceSnapshots as jest.Mock).mockResolvedValue([]);

    const res = await request(app).get(`/api/tier/masters/${MASTER_WALLET}/performance?days=14`);

    expect(res.status).toBe(200);
    expect(res.body.days).toBe(14);
    expect(tierService.getPerformanceSnapshots).toHaveBeenCalledWith(MOCK_VAULT_DB.id, 14);
  });

  it("defaults to days=30 when no query param provided", async () => {
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(MOCK_VAULT_DB);
    (tierService.getPerformanceSnapshots as jest.Mock).mockResolvedValue([]);

    await request(app).get(`/api/tier/masters/${MASTER_WALLET}/performance`);

    expect(tierService.getPerformanceSnapshots).toHaveBeenCalledWith(MOCK_VAULT_DB.id, 30);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("GET /api/tier/config", () => {
  let app: Application;
  beforeAll(() => {
    app = buildApp();
  });

  it("returns 200 with the normalised on-chain tier config", async () => {
    const mockConfig = {
      authority: ADMIN_WALLET,
      admin: ADMIN_WALLET,
      tiers: Array.from({ length: 5 }, (_, i) => ({ tierIndex: i + 1, label: `Tier ${i + 1}` })),
    };
    (tierService.getProtocolTierConfig as jest.Mock).mockResolvedValue(mockConfig);

    const res = await request(app).get("/api/tier/config");

    expect(res.status).toBe(200);
    expect(res.body.data.tiers).toHaveLength(5);
  });

  it("returns 400 when TierConfig has not been initialised on-chain", async () => {
    (tierService.getProtocolTierConfig as jest.Mock).mockRejectedValue(
      new BadRequestError("TierConfig has not been initialised on-chain yet."),
    );

    const res = await request(app).get("/api/tier/config");

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/initialised/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("POST /api/tier/masters/:address/refresh", () => {
  let app: Application;
  beforeAll(() => {
    app = buildApp();
    process.env.ANALYTICS_SERVICE_URL = "http://analytics-service";
    process.env.INTERNAL_API_KEY = "test-key";
  });
  afterAll(() => {
    delete process.env.ANALYTICS_SERVICE_URL;
    delete process.env.INTERNAL_API_KEY;
  });

  it("returns 401 when the request is unauthenticated", async () => {
    (authenticate as jest.Mock).mockImplementationOnce((_req: any, _res: any, next: any) =>
      next({ statusCode: 401, message: "No token provided", status: "fail" }),
    );

    const res = await request(app).post(`/api/tier/masters/${MASTER_WALLET}/refresh`);
    expect(res.status).toBe(401);
  });

  it("returns 403 when authenticated as a different wallet (non-owner)", async () => {
    // authenticate sets OTHER_WALLET instead of MASTER_WALLET
    (authenticate as jest.Mock).mockImplementationOnce((req: any, _res: any, next: any) => {
      req.user = { walletAddress: OTHER_WALLET, id: "user-2" };
      next();
    });
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(MOCK_VAULT_DB);

    const res = await request(app).post(`/api/tier/masters/${MASTER_WALLET}/refresh`);
    expect(res.status).toBe(403);
  });

  it("returns 200 and fires async refresh when called by the vault owner", async () => {
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(MOCK_VAULT_DB);
    (global as any).fetch.mockResolvedValue({ ok: true });

    const res = await request(app).post(`/api/tier/masters/${MASTER_WALLET}/refresh`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    // runForVault should be called (fire-and-forget, so we just check it was invoked)
    expect(global.fetch).toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("POST /api/tier/admin/set-verified-flags", () => {
  let app: Application;
  beforeAll(() => {
    process.env.ADMIN_WALLET = ADMIN_WALLET;
    app = buildApp();
  });
  afterAll(() => {
    delete process.env.ADMIN_WALLET;
  });

  it("returns 403 when authenticated as a non-admin wallet", async () => {
    // Default auth = MASTER_WALLET, which is not the admin
    const res = await request(app)
      .post("/api/tier/admin/set-verified-flags")
      .send({ masterVaultPda: VAULT_PDA, newFlags: 3 });

    expect(res.status).toBe(403);
  });

  it("returns 200 with transaction and decoded flags when called by admin", async () => {
    // Authenticate as admin
    (authenticate as jest.Mock).mockImplementationOnce((req: any, _res: any, next: any) => {
      req.user = { walletAddress: ADMIN_WALLET, id: "admin-1" };
      next();
    });
    (tierService.buildSetVerifiedFlagsTx as jest.Mock).mockResolvedValue("base64txstring==");

    const res = await request(app)
      .post("/api/tier/admin/set-verified-flags")
      .send({ masterVaultPda: VAULT_PDA, newFlags: 0b0011 });

    expect(res.status).toBe(200);
    expect(res.body.transaction).toBe("base64txstring==");
    expect(res.body.data.flagsDecoded.identityVerified).toBe(true);
    expect(res.body.data.flagsDecoded.riskAdjReturnPositive).toBe(true);
    expect(res.body.data.flagsDecoded.copierPnlNetPositive).toBe(false);
    expect(res.body.data.flagsDecoded.governanceApproved).toBe(false);
  });

  it("returns 400 when service throws BadRequestError for out-of-range flags", async () => {
    (authenticate as jest.Mock).mockImplementationOnce((req: any, _res: any, next: any) => {
      req.user = { walletAddress: ADMIN_WALLET, id: "admin-1" };
      next();
    });
    (tierService.buildSetVerifiedFlagsTx as jest.Mock).mockRejectedValue(
      new BadRequestError("newFlags must be a 4-bit value (0–15)"),
    );

    const res = await request(app)
      .post("/api/tier/admin/set-verified-flags")
      .send({ masterVaultPda: VAULT_PDA, newFlags: 99 });

    expect(res.status).toBe(400);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("POST /api/tier/admin/approve-downgrade", () => {
  let app: Application;
  beforeAll(() => {
    process.env.ADMIN_WALLET = ADMIN_WALLET;
    app = buildApp();
  });
  afterAll(() => {
    delete process.env.ADMIN_WALLET;
  });

  // Authenticate as admin for all tests in this block
  beforeEach(() => {
    (authenticate as jest.Mock).mockImplementation((req: any, _res: any, next: any) => {
      req.user = { walletAddress: ADMIN_WALLET, id: "admin-1" };
      next();
    });
  });

  it("returns 404 when the vault does not exist", async () => {
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue(null);

    const res = await request(app)
      .post("/api/tier/admin/approve-downgrade")
      .send({ masterVaultPda: VAULT_PDA, reject: false });

    expect(res.status).toBe(404);
  });

  it("returns 400 when the vault has no pending downgrade (pendingDowngradeTier = 0)", async () => {
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue({
      pendingDowngradeTier: 0,
      currentTier: 3,
      masterWallet: MASTER_WALLET,
    });

    const res = await request(app)
      .post("/api/tier/admin/approve-downgrade")
      .send({ masterVaultPda: VAULT_PDA, reject: false });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/no pending tier downgrade/i);
  });

  it("returns 200 with action='approved' when reject is false", async () => {
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue({
      pendingDowngradeTier: 2,
      currentTier: 3,
      masterWallet: MASTER_WALLET,
    });
    (tierService.buildApproveTierDowngradeTx as jest.Mock).mockResolvedValue("approvedtx==");

    const res = await request(app)
      .post("/api/tier/admin/approve-downgrade")
      .send({ masterVaultPda: VAULT_PDA, reject: false });

    expect(res.status).toBe(200);
    expect(res.body.data.action).toBe("approved");
    expect(res.body.transaction).toBe("approvedtx==");
  });

  it("returns 200 with action='rejected' when reject is true", async () => {
    (prisma.masterExecutionVault.findUnique as jest.Mock).mockResolvedValue({
      pendingDowngradeTier: 2,
      currentTier: 3,
      masterWallet: MASTER_WALLET,
    });
    (tierService.buildApproveTierDowngradeTx as jest.Mock).mockResolvedValue("rejectedtx==");

    const res = await request(app)
      .post("/api/tier/admin/approve-downgrade")
      .send({ masterVaultPda: VAULT_PDA, reject: true });

    expect(res.status).toBe(200);
    expect(res.body.data.action).toBe("rejected");
  });
});
