// zephyr-backend/src/tests/services/FollowService.test.ts

import { FollowService } from "../../services/FollowService";
import { prisma } from "@zephyr/db";
import { NotificationService } from "../../services/NotificationService";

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

jest.mock("@zephyr/db", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
    },
    follow: {
      create: jest.fn(),
      deleteMany: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
  },
}));

const mockNotificationService = {
  create: jest.fn().mockResolvedValue("notif-1"),
} as unknown as NotificationService;

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("FollowService", () => {
  let followService: FollowService;
  const FOLLOWER_ID = "follower-1";
  const MASTER_ID = "master-1";
  const MASTER_WALLET = "master-wallet-address";

  beforeEach(() => {
    followService = new FollowService(mockNotificationService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("follow", () => {
    it("successfully creates a follow relationship and notifies the master", async () => {
      (prisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce({
          id: MASTER_ID,
          displayName: "Master",
          walletAddress: MASTER_WALLET,
        }) // master
        .mockResolvedValueOnce({
          id: FOLLOWER_ID,
          displayName: "Follower",
          walletAddress: "follower-wallet",
        }); // follower

      (prisma.follow.create as jest.Mock).mockResolvedValue({
        id: "follow-1",
        createdAt: new Date(),
      });

      const result = await followService.follow(FOLLOWER_ID, MASTER_WALLET);

      expect(prisma.follow.create).toHaveBeenCalledWith({
        data: { followerId: FOLLOWER_ID, masterWallet: MASTER_WALLET },
        select: { id: true, createdAt: true },
      });
      expect(mockNotificationService.create).toHaveBeenCalledWith(
        MASTER_ID,
        "NEW_FOLLOWER",
        "New Follower",
        expect.stringContaining("Follower started following you"),
        expect.any(Object),
      );
      expect(result).toHaveProperty("followId", "follow-1");
    });

    it("throws 404 if master wallet not found", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(followService.follow(FOLLOWER_ID, MASTER_WALLET)).rejects.toMatchObject({
        status: 404,
        message: "Master wallet not found",
      });
    });

    it("throws 422 if user tries to follow themselves", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: FOLLOWER_ID,
        walletAddress: MASTER_WALLET,
      });

      await expect(followService.follow(FOLLOWER_ID, MASTER_WALLET)).rejects.toMatchObject({
        status: 422,
        message: "A user cannot follow themselves",
      });
    });

    it("throws 409 if already following (P2002)", async () => {
      (prisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce({ id: MASTER_ID, walletAddress: MASTER_WALLET })
        .mockResolvedValueOnce({ id: FOLLOWER_ID, walletAddress: "fw" });

      (prisma.follow.create as jest.Mock).mockRejectedValue({ code: "P2002" });

      await expect(followService.follow(FOLLOWER_ID, MASTER_WALLET)).rejects.toMatchObject({
        status: 409,
        message: "Already following this master",
      });
    });
  });

  describe("unfollow", () => {
    it("successfully removes a follow relationship", async () => {
      (prisma.follow.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });

      await followService.unfollow(FOLLOWER_ID, MASTER_WALLET);

      expect(prisma.follow.deleteMany).toHaveBeenCalledWith({
        where: { followerId: FOLLOWER_ID, masterWallet: MASTER_WALLET },
      });
    });

    it("throws 404 if follow relationship not found", async () => {
      (prisma.follow.deleteMany as jest.Mock).mockResolvedValue({ count: 0 });

      await expect(followService.unfollow(FOLLOWER_ID, MASTER_WALLET)).rejects.toMatchObject({
        status: 404,
        message: "Follow relationship not found",
      });
    });
  });

  describe("getFollowers", () => {
    it("returns paginated followers", async () => {
      (prisma.follow.count as jest.Mock).mockResolvedValue(1);
      (prisma.follow.findMany as jest.Mock).mockResolvedValue([
        {
          id: "f-1",
          createdAt: new Date(),
          follower: { id: "u-1", walletAddress: "w-1", displayName: "User 1" },
        },
      ]);

      const result = await followService.getFollowers(MASTER_WALLET, 1, 10);

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.items[0].user.id).toBe("u-1");
    });
  });

  describe("getFollowing", () => {
    it("returns paginated following", async () => {
      (prisma.follow.count as jest.Mock).mockResolvedValue(1);
      (prisma.follow.findMany as jest.Mock).mockResolvedValue([
        {
          id: "f-1",
          createdAt: new Date(),
          master: {
            walletAddress: MASTER_WALLET,
            displayName: "Master",
            masterExecutionVault: { currentTier: 3, vaultPda: "pda" },
          },
        },
      ]);

      const result = await followService.getFollowing(FOLLOWER_ID, 1, 10);

      expect(result.items).toHaveLength(1);
      expect(result.items[0].master.walletAddress).toBe(MASTER_WALLET);
    });
  });
});
