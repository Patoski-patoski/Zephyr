import { Router } from "express";
import { marketDataService } from "../services/MarketDataService";
import { jupiterService } from "../services/JupiterService";
import { logger } from "@zephyr/core";

const router = Router();

/**
 * GET /api/market/jupiter/quote
 *
 * Proxies Jupiter V6 Quote API to avoid CORS issues.
 */
router.get("/jupiter/quote", async (req, res, next) => {
  try {
    const { inputMint, outputMint, amount, slippageBps } = req.query;

    if (!inputMint || !outputMint || !amount) {
      return res.status(400).json({ success: false, error: "Missing required parameters" });
    }

    const onlyDirectRoutes = (req.query.onlyDirectRoutes as string) === "true";

    const quote = await jupiterService.getQuote(
      inputMint as string,
      outputMint as string,
      BigInt(amount as string),
      slippageBps ? parseInt(slippageBps as string) : undefined,
      onlyDirectRoutes,
    );

    res.json({
      success: true,
      data: quote,
    });
  } catch (error) {
    logger.error("Jupiter quote proxy failed", error);
    next(error);
  }
});

/**
 * POST /api/market/jupiter/swap-instructions
 *
 * Proxies Jupiter V6 Swap Instructions API to avoid CORS issues.
 */
router.post("/jupiter/swap-instructions", async (req, res, next) => {
  try {
    const { quoteResponse, userPublicKey, wrapAndUnwrapSol } = req.body;

    if (!quoteResponse || !userPublicKey) {
      return res.status(400).json({ success: false, error: "Missing required parameters" });
    }

    const instructions = await jupiterService.getSwapInstructions(
      quoteResponse,
      userPublicKey,
      wrapAndUnwrapSol,
    );

    res.json({
      success: true,
      data: instructions,
    });
  } catch (error) {
    logger.error("Jupiter swap-instructions proxy failed", error);
    next(error);
  }
});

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
