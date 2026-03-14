// backend/tests/routes/auth.test.ts

import express, { Application } from "express";
import request from "supertest";
import cookieParser from "cookie-parser";
import authRouter from "../../src/routes/auth";
import { prisma } from "../../src/database/client";
import * as jwtUtils from "../../src/utils/jwt";
import * as authUtils from "../../src/utils/auth";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("../../src/config/logger", () => ({
  __esModule: true,
  default: {
    child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
  },
}));

jest.mock("../../src/database/client", () => ({
  prisma: {
    nonce: {
      create: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  },
}));

jest.mock("../../src/middleware/rateLimiter", () => ({
  authLimiter: (req: any, res: any, next: any) => next(),
}));

jest.mock("../../src/utils/jwt");
jest.mock("../../src/utils/auth", () => ({
  isValidPublicKey: jest.fn().mockReturnValue(true),
  generateAuthMessage: jest.fn(),
  extractNonceFromMessage: jest.fn(),
  verifySignature: jest.fn(),
}));

// ─── App setup ────────────────────────────────────────────────────────────────

function buildApp(): Application {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth", authRouter);
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.statusCode ?? 500).json({ success: false, message: err.message });
  });
  return app;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Auth Routes", () => {
  let app: Application;
  const MOCK_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";

  beforeAll(() => {
    app = buildApp();
  });

  describe("POST /api/auth/nonce", () => {
    it("returns a nonce message", async () => {
      (authUtils.generateAuthMessage as jest.Mock).mockReturnValue({
        message: "Sign this message to authenticate: nonce123",
        nonce: "nonce123",
      });

      const res = await request(app)
        .post("/api/auth/nonce")
        .send({ walletAddress: MOCK_WALLET });

      expect(res.status).toBe(200);
      expect(res.body.nonce).toBe("nonce123");
      expect(prisma.nonce.create).toHaveBeenCalled();
    });
  });

  describe("POST /api/auth/verify", () => {
    it("verifies signature and returns tokens", async () => {
      (authUtils.extractNonceFromMessage as jest.Mock).mockReturnValue("nonce123");
      (prisma.nonce.findUnique as jest.Mock).mockResolvedValue({
        id: "nonce-id",
        nonce: "nonce123",
        walletAddress: MOCK_WALLET,
        expiresAt: new Date(Date.now() + 10000),
      });
      (authUtils.verifySignature as jest.Mock).mockReturnValue(true);
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: "user-id",
        walletAddress: MOCK_WALLET,
        displayName: "Test User",
      });
      (jwtUtils.generateAccessToken as jest.Mock).mockReturnValue("access-token");
      (jwtUtils.generateRefreshToken as jest.Mock).mockReturnValue("refresh-token");

      const res = await request(app)
        .post("/api/auth/verify")
        .send({
          walletAddress: MOCK_WALLET,
          signature: "valid-sig",
          message: "Sign this message to authenticate: nonce123",
        });

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBe("access-token");
      expect(res.header["set-cookie"]).toBeDefined();
    });
  });
});
