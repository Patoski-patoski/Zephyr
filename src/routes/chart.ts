// zephyr-backend/src/routes/chart.ts

import { Router } from "express";
import { chartService } from "../services/ChartService";
import { oraclePriceService } from "../services/OraclePriceService";
import { CandleInterval } from "@zephyr/db";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "chart" });
const router = Router();

/**
 * GET /api/chart?pair=SOL/USDC&interval=M1&limit=500
 */
router.get("/chart", async (req, res, next) => {
  try {
    const { pair, interval, limit } = req.query;

    if (!pair || !interval) {
      return res.status(400).json({ success: false, message: "Pair and interval are required." });
    }

    const intervalStr = String(interval);
    
    log.info("Chart request", { pair, interval: intervalStr });
    console.log("Chart request received:", { pair, interval: intervalStr });

    const data = await chartService.getCandles({
      pair: String(pair),
      interval: intervalStr,
      limit: limit ? parseInt(String(limit), 10) : 500,
    });

    console.log("Chart data result:", { dataLength: data?.length });
    res.json({ success: true, data });
  } catch (err) {
    console.log("Chart error:", err);
    log.error("Chart endpoint error", { error: err instanceof Error ? err.message : err });
    next(err);
  }
});

/**
 * GET /api/price?pair=SOL/USDC
 */
router.get("/price", async (req, res, next) => {
  try {
    const { pair } = req.query;

    if (!pair) {
      return res.status(400).json({ success: false, message: "Pair is required." });
    }

    const price = await oraclePriceService.getLatestPrice(String(pair));
    res.json({ success: true, data: price });
  } catch (err) {
    next(err);
  }
});

export default router;
