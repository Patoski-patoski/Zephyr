// zephyr-backend/src/routes/social.ts
//
// Milestone 2 — Week 11: Social Features
//
// Endpoints
// ─────────
//   POST   /api/social/masters/:address/follow      — follow a master (auth)
//   DELETE /api/social/masters/:address/follow      — unfollow a master (auth)
//   GET    /api/social/masters/:address/followers   — list followers (public)
//   GET    /api/social/me/following                 — masters I follow (auth)
//
//   GET    /api/notifications                       — notification feed (auth)
//   PUT    /api/notifications/:id/read              — mark one read (auth)
//   PUT    /api/notifications/read-all              — mark all read (auth)
//   GET    /api/notifications/unread-count          — badge count (auth)
//
// Wire-up (zephyr-backend/src/index.ts)
// ──────────────────────────────────────
//   import socialRoutes from "./routes/social";
//   this.app.use("/api", socialRoutes);

import { Router, Request, Response, NextFunction } from "express";
import { authenticate } from "../middleware/auth";
import { FollowService } from "../services/FollowService";
import { notificationService } from "../services/NotificationService";
import { cachingService, CACHE_TTL } from "../services/RedisCachingService";
import { serializeBigInt } from "@zephyr/core";

// ── Helpers

function parsePage(raw: unknown): number {
  const n = parseInt(String(raw ?? "1"), 10);
  return isNaN(n) || n < 1 ? 1 : n;
}

function parseLimit(raw: unknown, max = 50): number {
  const n = parseInt(String(raw ?? "20"), 10);
  if (isNaN(n) || n < 1) return 20;
  return Math.min(n, max);
}

/** Propagates errors into Express's error-handler pipeline */
const wrap =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) =>
    fn(req, res, next).catch(next);

// ── Instantiate services
//
// FollowService receives NotificationService via constructor injection so it
// can be tested by passing a mock without touching the module registry.

const followService = new FollowService(notificationService);

const router = Router();

// ─────────────────────────────────────────────────────────────────────────────
// FOLLOW ROUTES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * POST /api/social/masters/:address/follow
 *
 * Body: (none)
 * Auth: required — followerId is resolved from the verified JWT
 *
 * 201  { followId, followedAt }
 * 404  master wallet not found
 * 409  already following
 * 422  cannot follow yourself
 */
router.post(
  "/masters/:address/follow",
  authenticate,
  wrap(async (req, res) => {
    const masterWallet = req.params.address;
    const followerId = req.user!.id;

    const result = await followService.follow(followerId, masterWallet);

    res.status(201).json({
      success: true,
      data: result,
    });
  }),
);

/**
 * DELETE /api/social/masters/:address/follow
 *
 * Auth: required
 *
 * 200  { success: true }
 * 404  follow relationship not found
 */
router.delete(
  "/masters/:address/follow",
  authenticate,
  wrap(async (req, res) => {
    const masterWallet = req.params.address;
    const followerId = req.user!.id;

    await followService.unfollow(followerId, masterWallet);

    res.json({ success: true });
  }),
);

/**
 * GET /api/social/masters/:address/followers
 *
 * Public.  Query params: page, limit.
 *
 * 200  { items, total, page, limit, hasMore }
 */
router.get(
  "/masters/:address/followers",
  async (req, res, next) => {
    try {
      const masterWallet = req.params.address;
      const page = parsePage(req.query.page);
      const limit = parseLimit(req.query.limit);

      // Try cache first (only for page 1)
      if (page === 1) {
        const cacheKey = cachingService.buildKey("followers", masterWallet, limit);
        const cached = await cachingService.get<any>(cacheKey);
        if (cached.cached && cached.data) {
          res.setHeader("X-Cache", "HIT");
          return res.json({ success: true, data: cached.data, cached: true });
        }
      }

      const result = await followService.getFollowers(masterWallet, page, limit);

      // Cache only page 1
      if (page === 1) {
        const cacheKey = cachingService.buildKey("followers", masterWallet, limit);
        await cachingService.set(cacheKey, serializeBigInt(result), CACHE_TTL.SOCIAL_FEED);
      }
      res.setHeader("X-Cache", "MISS");
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/social/me/following
 *
 * Auth: required.  Returns masters the authenticated user follows.
 * Query params: page, limit.
 *
 * 200  { items, total, page, limit, hasMore }
 */
router.get(
  "/me/following",
  authenticate,
  wrap(async (req, res) => {
    const userId = req.user!.id;
    const page = parsePage(req.query.page);
    const limit = parseLimit(req.query.limit);

    const result = await followService.getFollowing(userId, page, limit);

    res.json({ success: true, data: result });
  }),
);

/**
 * GET /api/social/masters/:address/follow-status
 *
 * Auth: required.  Lightweight boolean — used to render the Follow button.
 *
 * 200  { isFollowing: boolean }
 */
router.get(
  "/masters/:address/follow-status",
  authenticate,
  wrap(async (req, res) => {
    const masterWallet = req.params.address;
    const followerId = req.user!.id;

    const isFollowing = await followService.isFollowing(followerId, masterWallet);

    res.json({ success: true, data: { isFollowing } });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// NOTIFICATION ROUTES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/notifications
 *
 * Auth: required.
 * Query params:
 *   page        — default 1
 *   limit       — default 20, max 50
 *   unreadOnly  — "true" to filter unread only
 *
 * 200  { items, total, unreadCount, page, limit, hasMore }
 */
router.get(
  "/notifications",
  authenticate,
  wrap(async (req, res) => {
    const userId = req.user!.id;
    const page = parsePage(req.query.page);
    const limit = parseLimit(req.query.limit);
    const unreadOnly = req.query.unreadOnly === "true";

    const result = await notificationService.getForUser(userId, page, limit, unreadOnly);

    res.json({ success: true, data: result });
  }),
);

/**
 * GET /api/notifications/unread-count
 *
 * Auth: required.  Lightweight endpoint for the notification badge.
 * Registered BEFORE /:id/read so Express does not match "unread-count" as an id.
 *
 * 200  { unreadCount: number }
 */
router.get(
  "/notifications/unread-count",
  authenticate,
  wrap(async (req, res) => {
    const userId = req.user!.id;
    const unreadCount = await notificationService.getUnreadCount(userId);

    res.json({ success: true, data: { unreadCount } });
  }),
);

/**
 * PUT /api/notifications/read-all
 *
 * Auth: required.
 * Registered BEFORE /:id/read so Express routes it correctly.
 *
 * 200  { updatedCount: number }
 */
router.put(
  "/notifications/read-all",
  authenticate,
  wrap(async (req, res) => {
    const userId = req.user!.id;
    const result = await notificationService.markAllRead(userId);

    res.json({ success: true, data: result });
  }),
);

/**
 * PUT /api/notifications/:id/read
 *
 * Auth: required.  Ownership is verified inside markRead().
 *
 * 200  { success: true }
 * 404  notification not found or belongs to another user
 */
router.put(
  "/notifications/:id/read",
  authenticate,
  wrap(async (req, res) => {
    const userId = req.user!.id;
    const notificationId = req.params.id;

    await notificationService.markRead(notificationId, userId);

    res.json({ success: true });
  }),
);

export default router;
