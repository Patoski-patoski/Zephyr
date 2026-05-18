import { Job } from "bullmq";
import { QueueService, logger } from "@zephyr/core";
import { PublicKey } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { initializeObserverPatternIndexer } from "./ObserverPatternIndexer";

const log = logger.child({ module: "MirrorTradeQueue" });

export interface MirrorTradeJobData {
  event: {
    positionId?: string;
    tokenIn: string;
    tokenOut: string;
    amountIn: string;
    price?: string;
    tradeType: any;
    minAmountOut?: string;
  };
  copier: {
    vaultPda: string;
    masterExecutionVaultPda: string;
    balance: string;
    maxTradeSizePct: number;
    id: string;
    masterExecutionVaultId: string;
  };
  originalSignature: string;
  executionSlot: number;
  eventReceivedAt: number;
}

/**
 * MirrorTradeQueue manages on-chain mirror trade execution via BullMQ.
 * It parallelizes execution across multiple copiers and provides retries.
 */
class MirrorTradeQueue {
  private queue = QueueService.createQueue<MirrorTradeJobData>("mirror-trade-execution");
  private worker = QueueService.createWorker<MirrorTradeJobData>(
    "mirror-trade-execution",
    async (job: Job<MirrorTradeJobData>) => {
      await this.processMirrorTrade(job);
    },
    { concurrency: 50 } // Explicitly parallelize for high speed
  );

  constructor() {
    this.worker.on("completed", (job) => {
      log.info(`✅ Mirror trade job ${job.id} completed`, {
        copier: job.data.copier.vaultPda,
        signature: job.data.originalSignature,
      });
    });

    this.worker.on("failed", (job, err) => {
      log.error(`❌ Mirror trade job ${job?.id} failed`, {
        error: err.message,
        copier: job?.data.copier.vaultPda,
      });
    });
  }

  /**
   * Add a mirror trade job to the queue.
   */
  public async addJob(data: MirrorTradeJobData) {
    if (!QueueService.isHealthy()) {
      log.warn(`Skipping mirror trade job - Redis is down`, { 
        copier: data.copier.vaultPda,
        signature: data.originalSignature 
      });
      return;
    }

    try {
      await this.queue.add(`mirror-${data.copier.vaultPda}-${data.originalSignature}`, data, {
        priority: 1,
      });
    } catch (err) {
      QueueService.handleRedisError(err);
      log.error("Failed to add mirror trade job", { error: (err as Error).message });
    }
  }

  /**
   * Process a mirror trade job.
   */
  private async processMirrorTrade(job: Job<MirrorTradeJobData>) {
    const { event, copier, originalSignature } = job.data;
    const observer = initializeObserverPatternIndexer();

    // Reconstruct complex types
    const reconstructedEvent = {
      ...event,
      positionId: event.positionId ? new BN(event.positionId) : undefined,
      amountIn: new BN(event.amountIn),
      price: event.price ? new BN(event.price) : undefined,
      minAmountOut: event.minAmountOut ? new BN(event.minAmountOut) : undefined,
      tokenIn: new PublicKey(event.tokenIn),
      tokenOut: new PublicKey(event.tokenOut),
    };

    // Use type-safe method call
    await observer.executeMirrorTrade(
      reconstructedEvent,
      copier,
      parseInt(job.id || "0"),
      originalSignature
    );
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

export const mirrorTradeQueue = new MirrorTradeQueue();
