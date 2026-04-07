import { Router } from "express";
import { marketDataService } from "../services/MarketDataService";
import { logger } from "@zephyr/core";

const router = Router();

/**
 * GET /api/market/trending
 * 
 * Returns top trending tokens on Solana from our Redis cache.
 * Caches refresh every 30 minutes in the background.
 * No rate limit - served from Redis cache.
 */
router.get("/trending", async (req, res, next) => {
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
 * Returns current SOL/USD price and 24h change from our Redis cache.
 * Refreshes every 60s in background.
 * No rate limit - served from Redis cache.
 */
router.get("/price/sol", async (req, res, next) => {
  try {
    const priceData = await marketDataService.getSolPrice();
    res.json({
      success: true,
      data: priceData,
    });
  } catch (error) {
    logger.error("Failed to serve SOL price", error);
    next(error);
  }
});

export default router;
