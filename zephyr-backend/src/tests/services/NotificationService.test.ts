// zephyr-backend/src/tests/services/NotificationService.test.ts

import { notificationService } from "../../services/NotificationService";
import { prisma, NotificationType } from "@zephyr/db";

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

jest.mock("@zephyr/db", () => {
  return {
    prisma: {
      notification: {
        create: jest.fn(),
        createMany: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      follow: {
        findMany: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
    },
    NotificationType: {
      NEW_FOLLOWER: "NEW_FOLLOWER",
      TRADE_EXECUTED: "TRADE_EXECUTED",
    },
    Prisma: {
      JsonNull: "null",
    },
  };
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("NotificationService", () => {
  const USER_ID = "user-1";

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("create", () => {
    it("successfully creates a single notification", async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        notifyTradeExecution: true,
        notifyVaultActivity: true,
        notifyCopyTrading: true,
      });
      (prisma.notification.create as jest.Mock).mockResolvedValue({ id: "notif-1" });

      const result = await notificationService.create(
        USER_ID,
        NotificationType.NEW_FOLLOWER,
        "Title",
        "Message",
      );

      expect(prisma.notification.create).toHaveBeenCalled();
      expect(result).toBe("notif-1");
    });
  });

  describe("createForFollowers", () => {
    it("successfully creates notifications for all followers", async () => {
      (prisma.follow.findMany as jest.Mock).mockResolvedValue([
        { followerId: "f-1" },
        { followerId: "f-2" },
      ]);
      (prisma.notification.createMany as jest.Mock).mockResolvedValue({ count: 2 });

      const count = await notificationService.createForFollowers(
        "master-wallet",
        NotificationType.TRADE_EXECUTED,
        "Trade",
        "Details",
      );

      expect(prisma.follow.findMany).toHaveBeenCalledWith({
        where: {
          masterWallet: "master-wallet",
          follower: { notifyCopyTrading: true },
        },
        select: { followerId: true },
      });
      expect(prisma.notification.createMany).toHaveBeenCalled();
      expect(count).toBe(2);
    });

    it("returns 0 if no followers found", async () => {
      (prisma.follow.findMany as jest.Mock).mockResolvedValue([]);

      const count = await notificationService.createForFollowers(
        "master-wallet",
        NotificationType.TRADE_EXECUTED,
        "Trade",
        "Details",
      );

      expect(count).toBe(0);
      expect(prisma.notification.createMany).not.toHaveBeenCalled();
    });
  });

  describe("getForUser", () => {
    it("returns paginated notification feed", async () => {
      (prisma.notification.count as jest.Mock).mockResolvedValue(10);
      (prisma.notification.findMany as jest.Mock).mockResolvedValue([
        {
          id: "n-1",
          type: "NEW_FOLLOWER",
          title: "T",
          message: "M",
          data: null,
          isRead: false,
          createdAt: new Date(),
        },
      ]);

      const result = await notificationService.getForUser(USER_ID, 1, 20);

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(10);
      expect(result.unreadCount).toBe(10);
    });
  });

  describe("markRead", () => {
    it("successfully marks a notification as read", async () => {
      (prisma.notification.findUnique as jest.Mock).mockResolvedValue({
        userId: USER_ID,
        isRead: false,
      });

      await notificationService.markRead("notif-1", USER_ID);

      expect(prisma.notification.update).toHaveBeenCalledWith({
        where: { id: "notif-1" },
        data: { isRead: true },
      });
    });

    it("throws 404 if notification not found or belongs to another user", async () => {
      (prisma.notification.findUnique as jest.Mock).mockResolvedValue({ userId: "other-user" });

      await expect(notificationService.markRead("notif-1", USER_ID)).rejects.toMatchObject({
        status: 404,
      });
    });

    it("does nothing if already read", async () => {
      (prisma.notification.findUnique as jest.Mock).mockResolvedValue({
        userId: USER_ID,
        isRead: true,
      });

      await notificationService.markRead("notif-1", USER_ID);

      expect(prisma.notification.update).not.toHaveBeenCalled();
    });
  });

  describe("markAllRead", () => {
    it("successfully marks all user notifications as read", async () => {
      (prisma.notification.updateMany as jest.Mock).mockResolvedValue({ count: 5 });

      const result = await notificationService.markAllRead(USER_ID);

      expect(prisma.notification.updateMany).toHaveBeenCalledWith({
        where: { userId: USER_ID, isRead: false },
        data: { isRead: true },
      });
      expect(result.updatedCount).toBe(5);
    });
  });
});
