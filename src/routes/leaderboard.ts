// zephyr-backend/src/routes/leaderboard.ts
//
// Milestone 2 — Week 10: Leaderboard API
//
// Endpoints (all mounted at /api/leaderboard):
//
//   PUBLIC
//     GET  /                       — paginated, filtered, sorted trader rankings
//     GET  /spotlight               — Trader of the Week section
//     GET  /alpha-signals           — protocol-wide signal grid
//     GET  /traders/:address/roi    — ROI chart data at [3,7,14,22,30] day intervals

import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";

import { leaderboardService, Period, SortField } from "../services/LeaderboardService";

import { globalLimiter } from "../middleware/rateLimiter";
import { handleZodError } from "../utils/errors/zodError";
import { serializeBigInt } from "../utils/serialization";
import { publicKeySchema } from "./schema";
import logger from "../config/logger";

const log = logger.child({ module: "leaderboardRoutes" });
const router = Router();

// ── Validation schemas

/**
 * Query params for GET /api/leaderboard
 *
 * period  — time window for aggregated metrics  (7d | 30d | 90d | all)
 * tier    — tier index filter  0=Unranked … 5=Institutional  (omit for all)
 * sort    — ranking field
 * page    — 1-based page number
 * limit   — rows per page (max 100)
 */
const leaderboardQuerySchema = z.object({
  period: z.enum(["7d", "30d", "90d", "all"]).default("30d"),
  tier: z.coerce.number().int().min(0).max(5).optional(),
  sort: z.enum(["pnl", "roi", "winRate", "maxDrawdown", "aum", "copiers", "volume"]).default("pnl"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const roiAddressSchema = z.object({ address: publicKeySchema });

// ── GET /api/leaderboard ──────────────────────────────────────────────────────
//
// Returns a ranked, paginated list of active master traders.
//
// Example:
//   GET /api/leaderboard?period=7d&sort=winRate&limit=10
//   GET /api/leaderboard?period=30d&tier=2&sort=volume
//
// Response shape:
//   {
//     success: true,
//     data: {
//       traders: LeaderboardEntry[],
//       total: number,
//       page: number,
//       limit: number
//     }
//   }

router.get("/", globalLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const query = leaderboardQuerySchema.parse(req.query);

    log.debug("Leaderboard request", query);

    const result = await leaderboardService.getLeaderboard({
      period: query.period as Period,
      tier: query.tier,
      sort: query.sort as SortField,
      page: query.page,
      limit: query.limit,
    });

    res.json({ success: true, data: serializeBigInt(result) });
  } catch (error) {
    handleZodError(error, next);
    next(error);
  }
});

// ── GET /api/leaderboard/spotlight ───────────────────────────────────────────
//
// Returns the Trader of the Week — the highest composite-scoring vault over
// the past 7 days — together with the three Figma highlight cards:
//   PNL (7D) | Win Rate | Max DD
//
// Response shape:
//   {
//     success: true,
//     data: {
//       trader: LeaderboardEntry | null,
//       week: "Mar 13 – Mar 20",
//       highlights: [
//         { label: "PNL (7D)", value: "$12,400", subLabel: "+8.3%" },
//         { label: "Win Rate",  value: "67.4%",  subLabel: "142 trades" },
//         { label: "Max DD",    value: "11.2%",  subLabel: "Max Drawdown" }
//       ]
//     }
//   }

router.get(
  "/spotlight",
  globalLimiter,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await leaderboardService.getSpotlight();
      res.json({ success: true, data: serializeBigInt(result) });
    } catch (error) {
      next(error);
    }
  },
);

// ── GET /api/leaderboard/alpha-signals ───────────────────────────────────────
//
// Returns the four protocol-wide "ALPHA SIGNALS" grid cards shown in Figma:
//   • Risk-Adjusted Ratio    (e.g. 4.8  OPTIMAL)
//   • Average Trade Hold     (e.g. 4.2h STABLE)
//   • Total Copier Equity    (e.g. $2.4M GROWING)
//   + bonus: totalActiveMasters, totalActiveCopiers, protocolVolumeUsd30d
//
// Response shape:
//   {
//     success: true,
//     data: {
//       riskAdjustedRatio:    { value: 4.8,  label: "...", status: "OPTIMAL" },
//       avgTradeHoldHours:    { value: 4.2,  label: "...", status: "STABLE" },
//       totalCopierEquityUsd: { value: 2400000, formatted: "$2.4M", status: "GROWING" },
//       totalActiveMasters:   12,
//       totalActiveCopiers:   340,
//       protocolVolumeUsd30d: 1250000
//     }
//   }

router.get(
  "/alpha-signals",
  globalLimiter,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await leaderboardService.getAlphaSignals();
      res.json({ success: true, data: serializeBigInt(result) });
    } catch (error) {
      next(error);
    }
  },
);

// ── GET /api/leaderboard/traders/:address/roi ────────────────────────────────
//
// Returns cumulative ROI chart data for a master trader at fixed day checkpoints:
//   [3, 7, 14, 22, 30]  (days elapsed since 30 days ago)
//
// This drives the "Trader Graph — cumulative ROI" in the Figma Trader Spotlight.
//
// :address — the master's Solana wallet address (base58)
//
// Response shape:
//   {
//     success: true,
//     data: {
//       intervals: [
//         { day: 3,  roiPct: 1.2, volumeUsd: 45000, winRatePct: 58, aumUsd: 120000, cumulativeVolumeUsd: 45000 },
//         { day: 7,  roiPct: 2.8, ... },
//         { day: 14, roiPct: 4.1, ... },
//         { day: 22, roiPct: 5.9, ... },
//         { day: 30, roiPct: 7.3, ... }
//       ]
//     }
//   }

router.get(
  "/traders/:address/roi",
  globalLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = roiAddressSchema.parse(req.params);
      const result = await leaderboardService.getTraderRoiChart(address);
      res.json({ success: true, data: serializeBigInt(result) });
    } catch (error) {
      handleZodError(error, next);
      next(error);
    }
  },
);

export default router;
