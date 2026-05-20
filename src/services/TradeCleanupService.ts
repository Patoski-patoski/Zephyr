import cron, { ScheduledTask } from "node-cron";
import { prisma } from "@zephyr/db";
import { logger } from "@zephyr/core";

const TRADE_RETENTION_DAYS = 7;

class TradeCleanupService {
  private scheduledTask: ScheduledTask | null = null;

  public start() {
    logger.info("🧹 TradeCleanupService starting...");

    this.scheduledTask = cron.schedule("0 0 * * *", async () => {
      await this.cleanupStaleTrades();
    });

    logger.info("🧹 Trade cleanup scheduled: daily at midnight");

    this.cleanupStaleTrades();
  }

  public stop() {
    if (this.scheduledTask) {
      this.scheduledTask.stop();
      this.scheduledTask = null;
      logger.info("🧹 TradeCleanupService stopped");
    }
  }

  private async cleanupStaleTrades() {
    try {
      const cutoffDate = new Date(Date.now() - TRADE_RETENTION_DAYS * 24 * 60 * 60 * 1000);

      const result = await prisma.trade.deleteMany({
        where: {
          executedAt: { lt: cutoffDate },
          status: { in: ["CONFIRMED", "FAILED"] },
        },
      });

      if (result.count > 0) {
        logger.info(
          `🧹 Cleaned up ${result.count} stale trades older than ${TRADE_RETENTION_DAYS} days`,
        );
      }
    } catch (error) {
      logger.error("🧹 Failed to cleanup stale trades:", error);
    }
  }
}

export const tradeCleanupService = new TradeCleanupService();
