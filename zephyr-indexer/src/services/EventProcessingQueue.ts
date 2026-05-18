import { Job } from "bullmq";
import { QueueService, logger } from "@zephyr/core";
import { VaultEvent } from "./EventListenerService";
import { indexer } from "./IndexerService";

const log = logger.child({ module: "EventProcessingQueue" });

/**
 * EventProcessingQueue handles domain-specific event logic (DB, Notifications, OHLC).
 * Decouples event handling from transaction parsing.
 */
class EventProcessingQueue {
  private queue = QueueService.createQueue<VaultEvent>("event-processing");
  private worker = QueueService.createWorker<VaultEvent>(
    "event-processing",
    async (job: Job<VaultEvent>) => {
      await this.processEvent(job);
    },
    { concurrency: 20 }
  );

  constructor() {
    this.worker.on("failed", (job, err) => {
      log.error(`❌ Event processing failed for ${job?.data.type} in ${job?.data.signature}`, {
        error: err.message,
      });
    });
  }

  public async addJob(data: VaultEvent) {
    if (!QueueService.isHealthy()) {
      log.warn(`Skipping event processing job - Redis is down`, { type: data.type, signature: data.signature });
      return;
    }

    try {
      await this.queue.add(`${data.type}-${data.signature}-${data.vaultAddress}`, data);
    } catch (err) {
      QueueService.handleRedisError(err);
      log.error("Failed to add event processing job", { error: (err as Error).message });
    }
  }

  private async processEvent(job: Job<VaultEvent>) {
    const event = job.data;
    // Call the original EventListenerService.handleEvent method
    await indexer.getEventListener().handleEvent(event);
  }

  public async stop() {
    await this.queue.close();
    await this.worker.close();
  }

  public async getStats() {
    return {
      waiting: await this.queue.getWaitingCount(),
      active: await this.queue.getActiveCount(),
      failed: await this.queue.getFailedCount(),
      completed: await this.queue.getCompletedCount(),
    };
  }
}

export const eventProcessingQueue = new EventProcessingQueue();
