import { prisma } from "@zephyr/db";
import { logger } from "@zephyr/core";

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

class NonceCleanupService {
  private intervalId: NodeJS.Timeout | null = null;

  public start() {
    logger.info("🧹 NonceCleanupService starting...");

    this.cleanupExpiredNonces();

    this.intervalId = setInterval(() => {
      this.cleanupExpiredNonces();
    }, CLEANUP_INTERVAL_MS);

    logger.info(`🧹 Nonce cleanup scheduled every ${CLEANUP_INTERVAL_MS / 60000} minutes`);
  }

  public stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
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
