import { Router } from "express";
import { marketDataService } from "../services/MarketDataService";
import { jupiterService } from "../services/JupiterService";
import { logger, BadRequestError, InternalServerError } from "@zephyr/core";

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
      return next(
        new BadRequestError("Missing required parameters: inputMint, outputMint, amount"),
      );
    }

    // Validate amount is a valid number
    if (isNaN(Number(amount))) {
      return next(new BadRequestError("Invalid amount parameter - must be a valid number"));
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
  } catch (error: any) {
    logger.error("Jupiter quote proxy failed", {
      error: error?.message,
      stack: error?.stack,
      inputMint: req.query.inputMint,
      outputMint: req.query.outputMint,
    });

    // If it's a known error message about "No routes found", return BadRequest
    if (error?.message?.includes("No swap route found")) {
      return next(new BadRequestError(error.message));
    }

    // If it's already a BadRequestError, pass it through
    if (error?.statusCode === 400) {
      return next(error);
    }

    // Otherwise, it's an unexpected error (network timeout, Jupiter API down, etc.)
    next(new InternalServerError("Failed to fetch quote from Jupiter API"));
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
      return next(new BadRequestError("Missing required parameters: quoteResponse, userPublicKey"));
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
  } catch (error: any) {
    logger.error("Jupiter swap-instructions proxy failed", {
      error: error?.message,
      stack: error?.stack,
      userPublicKey: req.body.userPublicKey,
    });

    // If it's a BadRequestError, pass it through
    if (error?.statusCode === 400) {
      return next(error);
    }

    // Otherwise, it's an unexpected error
    next(new InternalServerError("Failed to fetch swap instructions from Jupiter API"));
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
