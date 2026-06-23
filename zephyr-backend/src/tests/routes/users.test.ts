// backend/tests/routes/users.test.ts

import express, { Application } from "express";
import request from "supertest";
import usersRouter from "../../routes/users";
import { prisma } from "@zephyr/db";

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

jest.mock("../../middleware/auth", () => ({
  authenticate: jest.fn((req: any, _res: any, next: any) => {
    req.user = {
      walletAddress: "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9",
      id: "user-1",
    };
    next();
  }),
  requireOwnership: jest.fn(() => (req: any, _res: any, next: any) => next()),
}));

jest.mock("../../middleware/rateLimiter", () => ({
  profileUpdateLimiter: (req: any, res: any, next: any) => next(),
}));

jest.mock("@zephyr/db", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  },
}));

// ─── App setup ────────────────────────────────────────────────────────────────

function buildApp(): Application {
  const app = express();
  app.use(express.json());
  app.use("/api/users", usersRouter);
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.statusCode ?? 500).json({ success: false, message: err.message });
  });
  return app;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Users Routes", () => {
  let app: Application;
  const MOCK_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";

  beforeAll(() => {
    app = buildApp();
  });

  describe("GET /api/users/:address", () => {
    it("returns user profile on success", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        walletAddress: MOCK_WALLET,
        displayName: "Test User",
      });

      const res = await request(app).get(`/api/users/${MOCK_WALLET}`);

      expect(res.status).toBe(200);
      expect(res.body.user.walletAddress).toBe(MOCK_WALLET);
    });

    it("returns 404 if user not found", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      const res = await request(app).get(`/api/users/${MOCK_WALLET}`);

      expect(res.status).toBe(404);
    });
  });

  describe("PUT /api/users/:address", () => {
    it("updates user profile on success", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: "user-1",
        walletAddress: MOCK_WALLET,
        displayName: "Test User",
        username: null,
        twitter: null,
        discord: null,
        telegram: null,
        lastSocialsUpdate: null,
      });
      (prisma.user.update as jest.Mock).mockResolvedValue({
        id: "user-1",
        walletAddress: MOCK_WALLET,
        displayName: "Updated Name",
      });

      const res = await request(app)
        .put(`/api/users/${MOCK_WALLET}`)
        .send({ displayName: "Updated Name" });

      expect(res.status).toBe(200);
      expect(res.body.user.displayName).toBe("Updated Name");
    });
  });
});
