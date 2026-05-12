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
// Wire-up (zephyr-backend/src/index.ts)
// ──────────────────────────────────────
//   import socialRoutes from "./routes/social";
//   this.app.use("/api", socialRoutes);

import { Router, Request, Response, NextFunction } from "express";
import { authenticate } from "../middleware/auth";
import { FollowService } from "../services/FollowService";
import { socialFeedService } from "../services/SocialFeedService";
import { cachingService, CACHE_TTL } from "../services/RedisCachingService";
import { serializeBigInt } from "@zephyr/core";
import { prisma } from "@zephyr/db";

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
const followService = new FollowService();

const router = Router();

// ─────────────────────────────────────────────────────────────────────────────
// FEED ROUTES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/social/feed
 * Returns a paginated list of social posts.
 */
router.get(
  "/feed",
  wrap(async (req, res) => {
    const page = parsePage(req.query.page);
    const limit = parseLimit(req.query.limit);

    // Try cache first (only for page 1)
    if (page === 1) {
      const cacheKey = cachingService.buildKey("social", "feed", "page1", limit);
      const cached = await cachingService.get<any>(cacheKey);
      if (cached.cached && cached.data) {
        res.setHeader("X-Cache", "HIT");
        return res.json({ success: true, data: cached.data, cached: true });
      }
    }

    const posts = await socialFeedService.getFeed(page, limit);

    // Cache page 1
    if (page === 1) {
      const cacheKey = cachingService.buildKey("social", "feed", "page1", limit);
      await cachingService.set(cacheKey, serializeBigInt(posts), CACHE_TTL.SOCIAL_FEED);
    }

    res.setHeader("X-Cache", "MISS");
    res.json({
      success: true,
      data: posts,
    });
  }),
);

/**
 * POST /api/social/feed
 * Authenticated route to create a new social post.
 * Enforces vault-ownership restriction via service layer.
 */
router.post(
  "/feed",
  authenticate,
  wrap(async (req, res) => {
    const userId = req.user!.id;
    const { content } = req.body;

    const post = await socialFeedService.createPost(userId, content);

    // Invalidate first page cache to show new post immediately
    await cachingService.deletePattern("social:feed:page1:");

    res.status(201).json({
      success: true,
      data: post,
    });
  }),
);

// ─────────────────────────────────────────────────────────────────────────────
// FOLLOW ROUTES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * POST /api/social/masters/:address/follow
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

export default router;
