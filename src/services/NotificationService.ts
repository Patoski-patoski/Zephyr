// zephyr-backend/src/services/NotificationService.ts
//
// Milestone 2 — Week 11: Social Features
//
// Responsibilities
// ────────────────
// • create()          — insert a notification row (called internally by other services)
// • getForUser()      — paginated feed, optionally filtered to unread only
// • markRead()        — mark a single notification as read (ownership checked)
// • markAllRead()     — bulk-mark all of a user's notifications as read
// • getUnreadCount()  — lightweight unread badge count
//
// Callers
// ───────
// • FollowService              → NEW_FOLLOWER
// • IndexerService (indexer)  → TRADE_EXECUTED, PROFIT_TAKE, STOP_LOSS,
//                                TIER_UPGRADE, TIER_DOWNGRADE_STAGED
//
// Design notes
// ────────────
// • Notifications are append-only.  There is no delete endpoint.
//   A background job should archive rows older than 90 days.
// • The `data` JSON column carries event-specific context so the frontend
//   can render rich cards without making secondary API calls.
// • NotificationType values mirror the Prisma enum — imported from @zephyr/db
//   so there is a single source of truth enforced at DB level.

import { NotificationType, Prisma } from "@zephyr/db";
import { prisma } from "@zephyr/db";
import { logger } from "@zephyr/core";
import { webSocketService } from "./WebSocketService";

const log = logger.child({ module: "NotificationService" });

// ── Types ─────────────────────────────────────────────────────────────────────

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  /** Event-specific context.  Shape varies by NotificationType (see below). */
  data: Record<string, unknown> | null;
  isRead: boolean;
  createdAt: Date;
}

/**
 * Data shapes by NotificationType (for documentation; not enforced at runtime).
 *
 * NEW_FOLLOWER        → { followerId, followerWallet, followerDisplayName }
 * TRADE_EXECUTED      → { tradeId, masterWallet, tokenIn, tokenOut, amountUsd }
 * PROFIT_TAKE         → { tradeId, masterWallet, profitUsd, roiPct }
 * STOP_LOSS           → { tradeId, masterWallet, lossUsd, drawdownPct }
 * TIER_UPGRADE        → { masterWallet, previousTier, newTier }
 * TIER_DOWNGRADE_STAGED → { masterWallet, currentTier, pendingTier, reviewDate }
 */

export interface PaginatedNotifications {
  items: NotificationItem[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

// ── Service ───────────────────────────────────────────────────────────────────

export class NotificationService {
  // ── create ───────────────────────────────────────────────────────────────────
  //
  // Core write method.  All other services call this.
  // Returns the created notification's id.

  async create(
    userId: string,
    type: NotificationType,
    title: string,
    message: string,
    data?: Record<string, unknown>,
  ): Promise<string | null> {
    // 1. Check user preferences
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        notifyTradeExecution: true,
        notifyVaultActivity: true,
        notifyCopyTrading: true,
      },
    });

    if (!user) return null;

    let isEnabled = true;
    if (
      type === NotificationType.TRADE_EXECUTED ||
      type === NotificationType.PROFIT_TAKE ||
      type === NotificationType.STOP_LOSS
    ) {
      isEnabled = user.notifyTradeExecution;
    } else if (
      type === NotificationType.DEPOSIT ||
      type === NotificationType.WITHDRAWAL ||
      type === NotificationType.TIER_UPGRADE ||
      type === NotificationType.TIER_DOWNGRADE_STAGED ||
      type === NotificationType.NEW_FOLLOWER
    ) {
      isEnabled = user.notifyVaultActivity;
    }

    if (!isEnabled) {
      log.debug("Notification suppressed by user preferences", { userId, type });
      return null;
    }

    const notification = await prisma.notification.create({
      data: {
        userId,
        type,
        title,
        message,
        data: data ? (data as Prisma.InputJsonValue) : Prisma.JsonNull,
        isRead: false,
      },
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        data: true,
        isRead: true,
        createdAt: true,
      },
    });

    log.debug("Notification created", {
      id: notification.id,
      userId,
      type,
    });

    // 2. Broadcast via WebSocket
    webSocketService.sendToUser(userId, "NEW_NOTIFICATION", notification);

    return notification.id;
  }

  // ── createForFollowers ───────────────────────────────────────────────────────
  //
  // Convenience method for IndexerService events: notifies every user who
  // follows the given masterWallet.  Inserts rows in a single createMany call.
  // Returns the number of notifications inserted.

  async createForFollowers(
    masterWallet: string,
    type: NotificationType,
    title: string,
    message: string,
    data?: Record<string, unknown>,
  ): Promise<number> {
    // Resolve all follower user-ids for this master who have notifyCopyTrading enabled
    const follows = await prisma.follow.findMany({
      where: {
        masterWallet,
        follower: {
          notifyCopyTrading: true,
        },
      },
      select: { followerId: true },
    });

    if (follows.length === 0) return 0;

    const now = new Date();
    const rows = follows.map((f) => ({
      userId: f.followerId,
      type,
      title,
      message,
      data: data ? (data as Prisma.InputJsonValue) : Prisma.JsonNull,
      isRead: false,
      createdAt: now,
    }));

    const result = await prisma.notification.createMany({ data: rows });

    log.debug("Batch notifications created", {
      masterWallet,
      type,
      count: result.count,
    });

    // Broadcast update signal to each follower
    follows.forEach((f) => {
      webSocketService.sendToUser(f.followerId, "NOTIFICATIONS_UPDATED", { type });
    });

    return result.count;
  }

  // ── getForUser ───────────────────────────────────────────────────────────────
  //
  // Returns a paginated notification feed for a user.
  // Newest first.  Optionally filters to unread only.

  async getForUser(
    userId: string,
    page: number = 1,
    limit: number = 20,
    unreadOnly: boolean = false,
  ): Promise<PaginatedNotifications> {
    const offset = (page - 1) * limit;
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(unreadOnly ? { isRead: false } : {}),
    };

    const [total, unreadCount, rows] = await Promise.all([
      prisma.notification.count({ where }),
      // Always return the total unread count regardless of `unreadOnly` filter —
      // the frontend needs it to update the badge even when viewing all notifications.
      prisma.notification.count({ where: { userId, isRead: false } }),
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        select: {
          id: true,
          type: true,
          title: true,
          message: true,
          data: true,
          isRead: true,
          createdAt: true,
        },
      }),
    ]);

    const items: NotificationItem[] = rows.map((row) => ({
      ...row,
      data: (row.data as Record<string, unknown> | null) ?? null,
    }));

    return {
      items,
      total,
      unreadCount,
      page,
      limit,
      hasMore: offset + items.length < total,
    };
  }

  // ── markRead ─────────────────────────────────────────────────────────────────
  //
  // Marks a single notification as read.
  // Throws 404 if the notification doesn't exist or belongs to another user —
  // this prevents information leakage about other users' notification ids.

  async markRead(notificationId: string, userId: string): Promise<void> {
    const existing = await prisma.notification.findUnique({
      where: { id: notificationId },
      select: { userId: true, isRead: true },
    });

    if (!existing || existing.userId !== userId) {
      throw Object.assign(new Error("Notification not found"), { status: 404 });
    }

    if (existing.isRead) return; // idempotent — already read, nothing to do

    await prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true },
    });

    log.debug("Notification marked read", { notificationId, userId });
  }

  // ── markAllRead ──────────────────────────────────────────────────────────────

  async markAllRead(userId: string): Promise<{ updatedCount: number }> {
    const result = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });

    log.debug("All notifications marked read", {
      userId,
      updatedCount: result.count,
    });

    return { updatedCount: result.count };
  }

  // ── getUnreadCount ───────────────────────────────────────────────────────────
  //
  // Lightweight badge count.  Returns 0 for unknown users rather than throwing.

  async getUnreadCount(userId: string): Promise<number> {
    return prisma.notification.count({ where: { userId, isRead: false } });
  }
}

// Singleton — import this instance everywhere; do not construct a second one.
export const notificationService = new NotificationService();
