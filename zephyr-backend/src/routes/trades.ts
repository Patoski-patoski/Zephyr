// backend/src/routes/trades.ts

import express from "express";
import { tradeService } from "../services/TradeService";
import { cachingService, CACHE_TTL } from "../services/RedisCachingService";
import { NotFoundError } from "@zephyr/core";
import { handleZodError } from "../utils/errors/zodError";
import { serializeBigInt } from "@zephyr/core";
import { z } from "zod";
import { PublicKey } from "@solana/web3.js";

const router = express.Router();

const publicKeyParamSchema = z.object({
  address: z.string().refine(
    (val) => {
      try {
        new PublicKey(val);
        return true;
      } catch {
        return false;
      }
    },
    { message: "Invalid public key" },
  ),
});

const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

const signatureParamSchema = z.object({
  signature: z.string().min(1),
});

// ============================================
// TRADE ROUTES
// ============================================

/**
 * GET /api/trades/top-profitable
 * Get top profitable trades for Top Traders section (legacy)
 */
router.get("/top-profitable", async (req, res, next) => {
  try {
    const { limit } = paginationQuerySchema.parse(req.query);
    const cacheKey = cachingService.buildKey("trades", "topProfitable", limit);

    const cached = await cachingService.get<any>(cacheKey);
    if (cached.cached && cached.data) {
      res.setHeader("X-Cache", "HIT");
      return res.json({ success: true, data: cached.data, cached: true });
    }

    const trades = await tradeService.getTopProfitableTrades(limit);
    await cachingService.set(cacheKey, serializeBigInt(trades), CACHE_TTL.TOP_TRADES);
    res.setHeader("X-Cache", "MISS");
    res.json({
      success: true,
      data: serializeBigInt(trades),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/trades/first-callers
 * Get first caller for each token traded, ranked by ROI
 */
router.get("/first-callers", async (req, res, next) => {
  try {
    const { limit } = paginationQuerySchema.parse(req.query);
    const days = z.coerce.number().int().min(1).max(30).default(7).parse(req.query.days);
    const cacheKey = cachingService.buildKey("trades", "firstCallers", limit, days);

    const cached = await cachingService.get<any>(cacheKey);
    if (cached.cached && cached.data) {
      res.setHeader("X-Cache", "HIT");
      return res.json({ success: true, data: cached.data, cached: true });
    }

    const trades = await tradeService.getFirstCallers(limit, days);
    await cachingService.set(cacheKey, serializeBigInt(trades), CACHE_TTL.FIRST_CALLERS);
    res.setHeader("X-Cache", "MISS");
    res.json({
      success: true,
      data: serializeBigInt(trades),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/trades/recent
 * Get recent trades across all vaults
 */
router.get("/recent", async (req, res, next) => {
  try {
    const { limit } = paginationQuerySchema.parse(req.query);
    const cacheKey = cachingService.buildKey("trades", "recent", limit);

    const cached = await cachingService.get<any>(cacheKey);
    if (cached.cached && cached.data) {
      res.setHeader("X-Cache", "HIT");
      return res.json({ success: true, data: cached.data, cached: true });
    }

    const trades = await tradeService.getRecentTradesWithTier(limit);
    await cachingService.set(cacheKey, serializeBigInt(trades), CACHE_TTL.RECENT_TRADES);
    res.setHeader("X-Cache", "MISS");
    res.json({
      success: true,
      data: serializeBigInt(trades),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/trades/signature/:signature
 * Get a specific trade by its signature
 */
router.get("/signature/:signature", async (req, res, next) => {
  try {
    const { signature } = signatureParamSchema.parse(req.params);
    const trade = await tradeService.getTradeBySignature(signature);
    if (!trade) {
      throw new NotFoundError("Trade not found");
    }
    res.json({
      success: true,
      data: serializeBigInt(trade),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/trades/vault/:vaultPda
 * Get all trades for a specific vault
 */
router.get("/vault/:vaultPda", async (req, res, next) => {
  try {
    const vaultPda = req.params.vaultPda;
    const { limit, offset } = paginationQuerySchema.parse(req.query);
    const trades = await tradeService.getTradesByVault(vaultPda, limit, offset);
    res.json({
      success: true,
      data: serializeBigInt(trades),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/trades/vault/:vaultPda/stats
 * Get trade statistics for a specific vault
 */
router.get("/vault/:vaultPda/stats", async (req, res, next) => {
  try {
    const vaultPda = req.params.vaultPda;
    const stats = await tradeService.getTradeStats(vaultPda);
    res.json({
      success: true,
      data: stats,
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/trades/master/:masterWallet
 * Get all trades executed by a master trader
 */
router.get("/master/:masterWallet", async (req, res, next) => {
  try {
    const { address } = publicKeyParamSchema.parse({ address: req.params.masterWallet });
    const { limit, offset } = paginationQuerySchema.parse(req.query);
    const trades = await tradeService.getMasterTradeHistory(address, limit, offset);
    res.json({
      success: true,
      data: serializeBigInt(trades),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/trades/copier/:copierWallet
 * Get all trades copied by a specific copier
 */
router.get("/copier/:copierWallet", async (req, res, next) => {
  try {
    const { address } = publicKeyParamSchema.parse({ address: req.params.copierWallet });
    const { limit, offset } = paginationQuerySchema.parse(req.query);
    const trades = await tradeService.getCopierTradeHistory(address, limit, offset);
    res.json({
      success: true,
      data: serializeBigInt(trades),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/trades/copier-vault/:copierVaultId
 * Get all trades for a specific copier vault
 */
router.get("/copier-vault/:copierVaultId", async (req, res, next) => {
  try {
    const { limit, offset } = paginationQuerySchema.parse(req.query);
    const trades = await tradeService.getTradesByCopierVault(
      req.params.copierVaultId,
      limit,
      offset,
    );
    res.json({
      success: true,
      data: serializeBigInt(trades),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/trades/master/:signature/copiers
 * Get all copiers who mirrored a specific master trade
 */
router.get("/master/:signature/copiers", async (req, res, next) => {
  try {
    const { signature } = signatureParamSchema.parse(req.params);
    const copiedTrades = await tradeService.getCopiedTrades(signature);
    res.json({
      success: true,
      data: serializeBigInt(copiedTrades),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/trades/master/:masterWallet/count
 * Get total trade count for a master trader
 */
router.get("/master/:masterWallet/count", async (req, res, next) => {
  try {
    const { address } = publicKeyParamSchema.parse({ address: req.params.masterWallet });
    const masterVault = await tradeService.getMasterTradeHistory(address, 1, 0);
    const count =
      masterVault.length > 0
        ? await prisma.trade.count({
            where: { masterExecutionVaultId: masterVault[0].masterExecutionVaultId },
          })
        : 0;
    res.json({
      success: true,
      data: { count },
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

import { prisma } from "@zephyr/db";

export default router;
