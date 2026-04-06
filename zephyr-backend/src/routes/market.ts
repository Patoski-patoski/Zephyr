import { Router } from "express";
import { marketDataService } from "../services/MarketDataService";
import { logger } from "@zephyr/core";
import { globalLimiter } from "../middleware/rateLimiter";

const router = Router();

/**
 * GET /api/market/trending
 * 
 * Returns top trending tokens on Solana from our Redis cache.
 * Caches refresh every 30 minutes in the background.
 */
router.get("/trending", globalLimiter, async (req, res, next) => {
  try {
    const tokens = await marketDataService.getTrendingTokens();
    res.json({
      success: true,
      data: tokens,
    });
  } catch (error) {
    logger.error("Failed to serve trending tokens", error);
    next(error);
  }
});

/**
 * GET /api/market/price/sol
 * 
 * Returns current SOL/USD price from our Redis cache.
 * Refresh every 20s in background.
 */
router.get("/price/sol", globalLimiter, async (req, res, next) => {
  try {
    const price = await marketDataService.getSolPrice();
    res.json({
      success: true,
      data: { price },
    });
  } catch (error) {
    logger.error("Failed to serve SOL price", error);
    next(error);
  }
});

export default router;
