// zephyr-backend/src/tests/routes/social.test.ts

import express, { Application } from "express";
import request from "supertest";

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockFollowServiceInstance = {
  follow: jest.fn(),
  unfollow: jest.fn(),
  getFollowers: jest.fn(),
  getFollowing: jest.fn(),
  isFollowing: jest.fn(),
  getFollowerCount: jest.fn(),
};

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
      walletAddress: "follower-wallet",
      id: "follower-1",
    };
    next();
  }),
}));

jest.mock("../../services/FollowService", () => {
  return {
    FollowService: jest.fn().mockImplementation(() => mockFollowServiceInstance),
  };
});

// Import socialRouter AFTER mocks
import socialRouter from "../../routes/social";

// ─── App setup ────────────────────────────────────────────────────────────────

function buildApp(): Application {
  const app = express();
  app.use(express.json());
  app.use("/api", socialRouter);
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(err.status ?? 500).json({ success: false, message: err.message });
  });
  return app;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Social Routes", () => {
  let app: Application;
  const MASTER_WALLET = "master-wallet-address";

  beforeAll(() => {
    app = buildApp();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("POST /api/masters/:address/follow", () => {
    it("calls followService.follow and returns 201", async () => {
      mockFollowServiceInstance.follow.mockResolvedValue({
        followId: "f-1",
        followedAt: new Date(),
      });

      const res = await request(app).post(`/api/masters/${MASTER_WALLET}/follow`);

      expect(res.status).toBe(201);
      expect(mockFollowServiceInstance.follow).toHaveBeenCalledWith("follower-1", MASTER_WALLET);
      expect(res.body.success).toBe(true);
    });

    it("returns error status if follow fails", async () => {
      mockFollowServiceInstance.follow.mockRejectedValue({
        status: 409,
        message: "Already following",
      });

      const res = await request(app).post(`/api/masters/${MASTER_WALLET}/follow`);

      expect(res.status).toBe(409);
      expect(res.body.message).toBe("Already following");
    });
  });

  describe("DELETE /api/masters/:address/follow", () => {
    it("calls followService.unfollow and returns 200", async () => {
      mockFollowServiceInstance.unfollow.mockResolvedValue(undefined);

      const res = await request(app).delete(`/api/masters/${MASTER_WALLET}/follow`);

      expect(res.status).toBe(200);
      expect(mockFollowServiceInstance.unfollow).toHaveBeenCalledWith("follower-1", MASTER_WALLET);
    });
  });
});
