import { prisma, CandleInterval } from "@zephyr/db";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "CandleCleanupService" });

/**
 * Periodically prunes high-resolution candle data from the database to save space.
 * Strategy:
 * - S1, S5: Keep for 24 hours
 * - M1: Keep for 48 hours
 * - M5, M15: Keep for 7 days
 * - H1, D1: Keep forever
 */
class CandleCleanupService {
  private intervalId: NodeJS.Timeout | null = null;
  private readonly CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // Run every 6 hours

  public start() {
    log.info("🧹 CandleCleanupService starting...");

    // Run immediately on start
    this.pruneOldCandles();

    this.intervalId = setInterval(() => {
      this.pruneOldCandles();
    }, this.CLEANUP_INTERVAL_MS);

    log.info(
      `🧹 Candle cleanup scheduled every ${this.CLEANUP_INTERVAL_MS / (60 * 60 * 1000)} hours`,
    );
  }

  public stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      log.info("🧹 CandleCleanupService stopped");
    }
  }

  private async pruneOldCandles() {
    log.info("🧹 Starting candle pruning...");

    try {
      const now = new Date();

      // 1. S1, S5: 24h
      const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const resShort = await prisma.candle.deleteMany({
        where: {
          interval: { in: [CandleInterval.S1, CandleInterval.S5] },
          timestamp: { lt: dayAgo },
        },
      });

      // 2. M1: 48h
      const twoDaysAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000);
      const resM1 = await prisma.candle.deleteMany({
        where: {
          interval: CandleInterval.M1,
          timestamp: { lt: twoDaysAgo },
        },
      });

      // 3. M5, M15: 7 days
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const resMid = await prisma.candle.deleteMany({
        where: {
          interval: { in: [CandleInterval.M5, CandleInterval.M15] },
          timestamp: { lt: weekAgo },
        },
      });

      const totalDeleted = resShort.count + resM1.count + resMid.count;
      if (totalDeleted > 0) {
        log.info(
          `🧹 Candle pruning complete. Deleted ${totalDeleted} old candles.`,
          {
            short: resShort.count,
            m1: resM1.count,
            mid: resMid.count,
          },
        );
      } else {
        log.info("🧹 Candle pruning complete. No old candles found to prune.");
      }
    } catch (error) {
      log.error("🧹 Failed to prune old candles:", error);
    }
  }
}

export const candleCleanupService = new CandleCleanupService();
