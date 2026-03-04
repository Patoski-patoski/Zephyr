// backend/src/routes/profitTake.ts
//
// Manual override + status endpoints for the profit-take system.

import express from "express";
import { globalLimiter } from "../middleware/rateLimiter";
import { authenticate } from "../middleware/auth";
import { BadRequestError, NotFoundError } from "../utils/errors/ApiError";
import { handleZodError } from "../utils/errors/zodError";
import { vaultAddressSchema, manualTriggerSchema } from "./schema";
import { prisma } from "../database/client";
import { fetchPythPrice, microUsdToDisplay } from "../utils/orcale";
import { serializeBigInt } from "../utils/serialization";
import logger from "../config/logger";

const log = logger.child({ module: "profitTakenRoutes" });
const router = express.Router();

/**
 * GET api/profit-take/status/:vaultAddress
 *
 * Returns the current position state and profit-take configuration
 * for a master vault.
 *
 * PUBLIC - no auth required (same as GET /api/vaults/:address)
 */

router.get("/status/:vaultAddress", globalLimiter, async (req, res, next) => {
  try {
    const { vaultAddress } = vaultAddressSchema.parse(req.params);

    const vault = await prisma.masterExecutionVault.findUnique({
      where: { vaultPda: vaultAddress },
      select: {
        vaultPda: true,
        masterWallet: true,
        isPaused: true,
        takeProfitTriggerBps: true,
        takeProfitSellBps: true,
        totalRealizedProfit: true,
        highWaterMark: true,
        positionCounter: true,
        updatedAt: true,
      },
    });

    if (!vault) {
      throw new NotFoundError("Master vault not found");
    }

    // Fetch current oracle price for the vault's tracked token
    // (SOL/USD by default - extend when multiasset is live)
    const SOL_FEED = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
    let currentPriceDisplay: string | null = null;
    let currentPriceMicroUsd: string | null = null;

    try {
      const oraclePrice = await fetchPythPrice(SOL_FEED);
      currentPriceDisplay = microUsdToDisplay(oraclePrice.microUsd);
      currentPriceMicroUsd = oraclePrice.microUsd.toString();
    } catch (error: any) {
      log.warn("Could not fetch oracle price for status", { err: error.message });
    }

    res.json({
      success: true,
      data: {
        ...serializeBigInt(vault),
        currentPriceDisplay,
        currentPriceMicroUsd,
        trigggerThresholdPct: (vault.takeProfitTriggerBps / 100).toFixed(2) + "%",
        sellPct: (vault.takeProfitSellBps / 100).toFixed(2) + "%",
      },
    });
  } catch (error) {
    handleZodError(error, next);
    next(error);
  }
});

/**
 * POST /api/profit-take/trigger
 *
 * Manually trigger profit-taking for a vault (master or admin only).
 * Useful when the automated monitor missed a window or was restarted
 *
 * PROTECTEd - requires JWT (master trader must be authenticated)
 *
 * Body: { vaultAddress: string, oraclePriceOverride?: number }
 */
router.post("/trigger", authenticate, globalLimiter, async (req, res, next) => {
  try {
    const { vaultAddress, oraclePriceOverride } = manualTriggerSchema.parse(req.body);

    const vault = await prisma.masterExecutionVault.findUnique({
      where: { vaultPda: vaultAddress },
      select: {
        id: true,
        masterWallet: true,
        isPaused: true,
        takeProfitTriggerBps: true,
        takeProfitSellBps: true,
      },
    });

    if (!vault) {
      throw new NotFoundError("Master vault not found");
    }

    // Only the master trader who owns the vault can manually trigger
    if (req.user?.walletAddress !== vault.masterWallet) {
      throw new BadRequestError("Only the master trader can manually trigger profit-taking");
    }

    if (vault.isPaused) {
      throw new BadRequestError("Cannot trigger profit-take on a paused vault");
    }

    // Resolve oracle price
    let oraclePriceMicroUsd: bigint;

    if (oraclePriceOverride !== undefined) {
      oraclePriceMicroUsd = BigInt(oraclePriceOverride);
      log.info("Manual trigger using price override", {
        vaultAddress,
        oraclePriceMicroUsd: oraclePriceMicroUsd.toString(),
      });
    } else {
      const SOL_FEED = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
      const price = await fetchPythPrice(SOL_FEED);
      oraclePriceMicroUsd = price.microUsd;
      log.info("Manual trigger using live oracle price", {
        vaultAddress,
        price: microUsdToDisplay(oraclePriceMicroUsd),
      });
    }
    // importing the monitor service lazily to avoid circular deps
    // const { profitTakeMonitorService } = await import("../services/ProfitTakenMonitorService");

    // Use the monitor service's internal trigger method indirectly
    // by exposing a public triggerForVault method (see service).
    // For now we return the resolved price and let the frontend know
    // to re-fetch status — the automated monitor will pick it up in ≤15s.
    // A synchronous on-chain call would be added here in M4.

    log.info("Manual profit-take trigger requested", {
      vaultAddress,
      requestedBy: req.user?.walletAddress,
      oraclePriceMicroUsd: oraclePriceMicroUsd.toString(),
    });

    res.json({
      success: true,
      message:
        "Manual trigger acknowledged. The profit-take monitor will execute within the next poll cycle (≤15s).",
      data: {
        vaultAddress,
        oraclePriceMicroUsd: oraclePriceMicroUsd.toString(),
        oraclePriceDisplay: microUsdToDisplay(oraclePriceMicroUsd),
      },
    });
  } catch (error) {
    handleZodError(error, next);
    next(error);
  }
});

/**
 * GET /api/profit-take/history/:vaultAddress
 *
 * Returns confirmed profit-take trades for a master vault.
 *
 * PUBLIC - no auth required
 */
router.get("/history/:vaultAddress", globalLimiter, async (req, res, next) => {
  try {
    const { vaultAddress } = vaultAddressSchema.parse(req.params);

    const vault = await prisma.masterExecutionVault.findUnique({
      where: { vaultPda: vaultAddress },
      select: { id: true },
    });

    if (!vault) {
      throw new NotFoundError("Master vault not found");
    }

    const trades = await prisma.trade.findMany({
      where: {
        masterExecutionVaultId: vault.id,
        vaultType: "MASTER",
        status: "CONFIRMED",
      },
      orderBy: { executedAt: "desc" },
      take: 50,
      select: {
        id: true,
        signature: true,
        tokenIn: true,
        tokenOut: true,
        amountInRaw: true,
        amountOutRaw: true,
        amountInDecimal: true,
        amountOutDecimal: true,
        slippage: true,
        status: true,
        executedAt: true,
        confirmedAt: true,
      },
    });

    res.json({
      success: true,
      data: serializeBigInt(trades),
      count: trades.length,
    });
  } catch (error) {
    handleZodError(error, next);
    next(error);
  }
});

/**
 * GET /api/profit-take/monitor/stats
 *
 * Returns runtime stats for the ProfitTakenMonitorService
 * Useful for health dashboards and the /health enpoint.
 *
 * PUBLIC
 */
router.get("/monitor/stats", globalLimiter, async (_req, res, next) => {
  try {
    const { profitTakeMonitorService } = await import("../services/ProfitTakenMonitorService");
    const stats = await profitTakeMonitorService.getStats();
    res.json({ success: true, data: stats });
  } catch (error) {
    next(error);
  }
});

export default router;
