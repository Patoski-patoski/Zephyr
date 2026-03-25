// zephyr-backend/src/services/ChartService.ts

import { prisma, CandleInterval } from "@zephyr/db";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "ChartService" });

export interface ChartParams {
  pair: string;
  interval: CandleInterval;
  limit?: number;
}

class ChartService {
  /**
   * Fetch historical candles for a specific pair and timeframe.
   */
  async getCandles(params: ChartParams) {
    const { pair, interval, limit = 500 } = params;

    log.debug("Fetching candles", { pair, interval, limit });

    const candles = await prisma.candle.findMany({
      where: {
        pair,
        interval,
      },
      orderBy: {
        timestamp: "desc",
      },
      take: limit,
      select: {
        timestamp: true,
        open: true,
        high: true,
        low: true,
        close: true,
        volume: true,
      },
    });

    // Return in ascending order for charting libraries
    return candles.reverse().map((c) => ({
      time: Math.floor(c.timestamp.getTime() / 1000),
      open: parseFloat(c.open.toString()),
      high: parseFloat(c.high.toString()),
      low: parseFloat(c.low.toString()),
      close: parseFloat(c.close.toString()),
      volume: parseFloat(c.volume.toString()),
    }));
  }
}

export const chartService = new ChartService();
