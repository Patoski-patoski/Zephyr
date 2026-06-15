// zephyr-indexer/src/services/OHLCService.ts

import { prisma, CandleInterval, Candle } from "@zephyr/db";
import { logger } from "@zephyr/core";
import { Decimal } from "@prisma/client/runtime/client";

const log = logger.child({ module: "OHLCService" });
const INTERNAL_KEY = process.env.INTERNAL_API_KEY || "";
const BACKEND_URL = process.env.BACKEND_INTERNAL_URL || "http://localhost:3002";

/**
 * Aggregates on-chain trades into OHLC candles for various timeframes.
 */
class OHLCService {
  private readonly INTERVALS: CandleInterval[] = [
    CandleInterval.S1,
    CandleInterval.S5,
    CandleInterval.M1,
    CandleInterval.M5,
    CandleInterval.M15,
    CandleInterval.H1,
    CandleInterval.D1,
  ];

  /**
   * Process a new trade and update all corresponding candles.
   */
  async recordTrade(params: {
    pair: string;
    price: Decimal;
    volumeUsd: Decimal;
    timestamp: Date;
  }): Promise<void> {
    const { pair, price, volumeUsd, timestamp } = params;

    log.debug("Recording trade for OHLC", {
      pair,
      price: price.toString(),
      volumeUsd: volumeUsd.toString(),
    });

    for (const interval of this.INTERVALS) {
      await this.updateCandle(pair, interval, price, volumeUsd, timestamp);
    }
  }

  /**
   * Calculate bucket start time for a given interval.
   */
  private getBucketStart(timestamp: Date, interval: CandleInterval): Date {
    const d = new Date(timestamp);
    d.setMilliseconds(0);

    switch (interval) {
      case CandleInterval.S1:
        // No change needed for seconds
        break;
      case CandleInterval.S5:
        d.setSeconds(Math.floor(d.getSeconds() / 5) * 5);
        break;
      case CandleInterval.M1:
        d.setSeconds(0);
        break;
      case CandleInterval.M5:
        d.setSeconds(0);
        d.setMinutes(Math.floor(d.getMinutes() / 5) * 5);
        break;
      case CandleInterval.M15:
        d.setSeconds(0);
        d.setMinutes(Math.floor(d.getMinutes() / 15) * 15);
        break;
      case CandleInterval.H1:
        d.setSeconds(0);
        d.setMinutes(0);
        break;
      case CandleInterval.D1:
        d.setSeconds(0);
        d.setMinutes(0);
        d.setHours(0);
        break;
    }
    return d;
  }

  /**
   * Upsert a candle record.
   */
  private async updateCandle(
    pair: string,
    interval: CandleInterval,
    price: Decimal,
    volumeUsd: Decimal,
    timestamp: Date,
  ): Promise<void> {
    const bucketStart = this.getBucketStart(timestamp, interval);

    try {
      // We use a transaction or fine-grained upsert logic.
      // Since Multiple trades can hit the same bucket in one block.

      let finalCandle: Candle;

      const existing = await prisma.candle.findUnique({
        where: {
          pair_interval_timestamp: {
            pair,
            interval,
            timestamp: bucketStart,
          },
        },
      });

      if (!existing) {
        finalCandle = await prisma.candle.create({
          data: {
            pair,
            interval,
            timestamp: bucketStart,
            open: price,
            high: price,
            low: price,
            close: price,
            volume: volumeUsd,
          },
        });
      } else {
        const newHigh = Decimal.max(existing.high, price);
        const newLow = Decimal.min(existing.low, price);

        finalCandle = await prisma.candle.update({
          where: { id: existing.id },
          data: {
            high: newHigh,
            low: newLow,
            close: price,
            volume: existing.volume.add(volumeUsd),
          },
        });
      }

      // Push update to backend via internal API for WebSocket broadcast
      this.pushUpdate(finalCandle).catch((err) =>
        log.error("Push update failed", { err: err.message }),
      );
    } catch (err: any) {
      log.error("Failed to update candle", {
        pair,
        interval,
        err: err.message,
      });
    }
  }

  /**
   * Pushes a candle update to the backend for real-time broadcasting.
   */
  private async pushUpdate(candle: Candle): Promise<void> {
    try {
      // Serialize Decimal and Date for JSON
      const payload = {
        ...candle,
        time: Math.floor(candle.timestamp.getTime() / 1000),
        open: parseFloat(candle.open.toString()),
        high: parseFloat(candle.high.toString()),
        low: parseFloat(candle.low.toString()),
        close: parseFloat(candle.close.toString()),
        volume: parseFloat(candle.volume.toString()),
      };

      const response = await fetch(`${BACKEND_URL}/internal/chart/candle`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-key": INTERNAL_KEY,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        log.warn("Failed to push candle update to backend", {
          status: response.status,
        });
      }
    } catch (err: any) {
      log.error("Error pushing candle update", { err: err.message });
    }
  }
}

export const ohlcService = new OHLCService();
