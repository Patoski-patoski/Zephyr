import cron, { ScheduledTask } from "node-cron";
import { prisma } from "@zephyr/db";
import { logger } from "@zephyr/core";

class NonceCleanupService {
  private scheduledTask: ScheduledTask | null = null;


  public start() {
    logger.info("🧹 NonceCleanupService starting...");

    // Run every hour
    this.scheduledTask = cron.schedule("0 * * * *", async () => {
      await this.cleanupExpiredNonces();
    });

    logger.info("🧹 Nonce cleanup scheduled: every hour");
    
    this.cleanupExpiredNonces();
  }

  public stop() {
    if (this.scheduledTask) {
      this.scheduledTask.stop();
      this.scheduledTask = null;
      logger.info("🧹 NonceCleanupService stopped");
    }
  }


  private async cleanupExpiredNonces() {
    try {
      const result = await prisma.nonce.deleteMany({
        where: {
          expiresAt: {
            lt: new Date(),
          },
        },
      });

      if (result.count > 0) {
        logger.info(`🧹 Cleaned up ${result.count} expired nonces`);
      }
    } catch (error) {
      logger.error("🧹 Failed to cleanup expired nonces:", error);
    }
  }
}

export const nonceCleanupService = new NonceCleanupService();