// zephyr-backend/src/services/FollowService.ts
//
// Milestone 2 — Week 11: Social Features
//
// Responsibilities
// ────────────────
// • follow(followerId, masterWallet)   — create Follow row; emit NEW_FOLLOWER
// • unfollow(followerId, masterWallet) — remove Follow row
// • getFollowers(masterWallet)         — paginated list of users following a master
// • getFollowing(userId)               — paginated list of masters a user follows
// • isFollowing(followerId, masterWallet) — boolean check
// • getFollowerCount(masterWallet)     — lightweight count for profile cards
//
// Design notes
// ────────────
// • masterWallet references users.walletAddress, not users.id — consistent with
//   how masters are identified throughout the rest of the codebase.
// • NotificationService is injected at construction time to keep FollowService
//   unit-testable (swap in a mock without touching the module).
// • All public methods are async; callers should handle errors at the route layer.

import { prisma } from "@zephyr/db";
import { NotificationService } from "./NotificationService";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "FollowService" });

// ── Types ─────────────────────────────────────────────────────────────────────

export interface FollowerEntry {
  followId: string;
  followedAt: Date;
  user: {
    id: string;
    walletAddress: string;
    displayName: string | null;
    avatar: string | null;
    isVerified: boolean;
  };
}

export interface FollowingEntry {
  followId: string;
  followedAt: Date;
  master: {
    walletAddress: string;
    displayName: string | null;
    avatar: string | null;
    isVerified: boolean;
    currentTier: number;
    /** Nullable — vault may not exist yet for very new masters */
    vaultPda: string | null;
  };
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

// ── Service ───────────────────────────────────────────────────────────────────

export class FollowService {
  constructor(private readonly notificationService: NotificationService) {}

  // ── follow ──────────────────────────────────────────────────────────────────
  //
  // Creates a Follow row.  Returns the new row, or throws if:
  //   • the master wallet does not belong to a registered user
  //   • the follower is trying to follow themselves
  //   • the follow relationship already exists (unique constraint)

  async follow(
    followerId: string,
    masterWallet: string,
  ): Promise<{ followId: string; followedAt: Date }> {
    // Resolve master user so we can:
    //   (a) verify the wallet belongs to a real user
    //   (b) send a notification using their id
    const masterUser = await prisma.user.findUnique({
      where: { walletAddress: masterWallet },
      select: { id: true, displayName: true, walletAddress: true },
    });

    if (!masterUser) {
      throw Object.assign(new Error("Master wallet not found"), { status: 404 });
    }

    // Resolve follower so we can personalise the notification message
    const followerUser = await prisma.user.findUnique({
      where: { id: followerId },
      select: { displayName: true, walletAddress: true },
    });

    if (!followerUser) {
      throw Object.assign(new Error("Follower user not found"), { status: 404 });
    }

    if (masterUser.id === followerId) {
      throw Object.assign(new Error("A user cannot follow themselves"), {
        status: 422,
      });
    }

    // Attempt the insert — the DB unique constraint on (followerId, masterWallet)
    // acts as a second line of defence against duplicates.
    let follow: { id: string; createdAt: Date };
    try {
      follow = await prisma.follow.create({
        data: { followerId, masterWallet },
        select: { id: true, createdAt: true },
      });
    } catch (err: any) {
      if (err.code === "P2002") {
        throw Object.assign(new Error("Already following this master"), { status: 409 });
      }
      throw err;
    }

    log.info("Follow created", {
      followId: follow.id,
      followerId,
      masterWallet,
    });

    // Notify the master that they have a new follower.
    // Fire-and-forget — a notification failure must never break the follow action.
    const followerName =
      followerUser.displayName ??
      `${followerUser.walletAddress.slice(0, 4)}…${followerUser.walletAddress.slice(-4)}`;

    this.notificationService
      .create(
        masterUser.id,
        "NEW_FOLLOWER",
        "New Follower",
        `${followerName} started following you`,
        {
          followerId,
          followerWallet: followerUser.walletAddress,
          followerDisplayName: followerName,
        },
      )
      .catch((err) =>
        log.warn("Failed to send NEW_FOLLOWER notification", {
          message: err.message,
          masterId: masterUser.id,
          followerId,
        }),
      );

    return { followId: follow.id, followedAt: follow.createdAt };
  }

  // ── unfollow ─────────────────────────────────────────────────────────────────

  async unfollow(followerId: string, masterWallet: string): Promise<void> {
    const deleted = await prisma.follow.deleteMany({
      where: { followerId, masterWallet },
    });

    if (deleted.count === 0) {
      throw Object.assign(new Error("Follow relationship not found"), { status: 404 });
    }

    log.info("Follow removed", { followerId, masterWallet });
  }

  // ── getFollowers ─────────────────────────────────────────────────────────────
  //
  // Returns a paginated list of users who follow the given master wallet.

  async getFollowers(
    masterWallet: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<PaginatedResult<FollowerEntry>> {
    const offset = (page - 1) * limit;

    const [total, rows] = await Promise.all([
      prisma.follow.count({ where: { masterWallet } }),
      prisma.follow.findMany({
        where: { masterWallet },
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        select: {
          id: true,
          createdAt: true,
          follower: {
            select: {
              id: true,
              walletAddress: true,
              displayName: true,
              avatar: true,
              isVerified: true,
            },
          },
        },
      }),
    ]);

    const items: FollowerEntry[] = rows.map((row) => ({
      followId: row.id,
      followedAt: row.createdAt,
      user: row.follower,
    }));

    return { items, total, page, limit, hasMore: offset + items.length < total };
  }

  // ── getFollowing ─────────────────────────────────────────────────────────────
  //
  // Returns a paginated list of masters a given user follows.

  async getFollowing(
    userId: string,
    page: number = 1,
    limit: number = 20,
  ): Promise<PaginatedResult<FollowingEntry>> {
    const offset = (page - 1) * limit;

    const [total, rows] = await Promise.all([
      prisma.follow.count({ where: { followerId: userId } }),
      prisma.follow.findMany({
        where: { followerId: userId },
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        select: {
          id: true,
          createdAt: true,
          master: {
            select: {
              walletAddress: true,
              displayName: true,
              avatar: true,
              isVerified: true,
              masterExecutionVault: {
                select: { currentTier: true, vaultPda: true },
              },
            },
          },
        },
      }),
    ]);

    const items: FollowingEntry[] = rows.map((row) => ({
      followId: row.id,
      followedAt: row.createdAt,
      master: {
        walletAddress: row.master.walletAddress,
        displayName: row.master.displayName,
        avatar: row.master.avatar,
        isVerified: row.master.isVerified,
        currentTier: row.master.masterExecutionVault?.currentTier ?? 0,
        vaultPda: row.master.masterExecutionVault?.vaultPda ?? null,
      },
    }));

    return { items, total, page, limit, hasMore: offset + items.length < total };
  }

  // ── isFollowing

  async isFollowing(followerId: string, masterWallet: string): Promise<boolean> {
    const row = await prisma.follow.findUnique({
      where: { unique_follow: { followerId, masterWallet } },
      select: { id: true },
    });
    return row !== null;
  }

  // ── getFollowerCount
  //
  // Lightweight count for master profile cards — avoids fetching full rows.

  async getFollowerCount(masterWallet: string): Promise<number> {
    return prisma.follow.count({ where: { masterWallet } });
  }
}
