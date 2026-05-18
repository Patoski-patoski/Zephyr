import { Job } from "bullmq";
import { QueueService, logger, solanaService } from "@zephyr/core";
import { indexer } from "./IndexerService";

const log = logger.child({ module: "TransactionIngestionQueue" });

export interface TransactionIngestionJobData {
  signature: string;
  slot: number;
}

/**
 * TransactionIngestionQueue handles the fetching of parsed transactions from RPC.
 * This is the primary bottleneck and is now decoupled from the WebSocket listener.
 */
class TransactionIngestionQueue {
  private queue = QueueService.createQueue<TransactionIngestionJobData>("transaction-ingestion");
  private worker = QueueService.createWorker<TransactionIngestionJobData>(
    "transaction-ingestion",
    async (job: Job<TransactionIngestionJobData>) => {
      await this.processTransaction(job);
    },
    { 
      concurrency: 10,
      limiter: {
        max: 50, // Limit RPC calls per second if needed
        duration: 1000
      }
    }
  );

  constructor() {
    this.worker.on("failed", (job, err) => {
      log.error(`❌ Transaction ingestion failed for ${job?.data.signature}`, {
        error: err.message,
      });
    });
  }

  public async addJob(data: TransactionIngestionJobData) {
    if (!QueueService.isHealthy()) {
      log.warn(`Skipping transaction ingestion job - Redis is down`, { signature: data.signature });
      return;
    }

    try {
      await this.queue.add(`tx-${data.signature}`, data);
    } catch (err) {
      QueueService.handleRedisError(err);
      log.error("Failed to add transaction job", { error: (err as Error).message });
    }
  }

  private async processTransaction(job: Job<TransactionIngestionJobData>) {
    const { signature } = job.data;
    const connection = solanaService.getConnection();

    const tx = await connection.getParsedTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });

    if (!tx) {
      log.debug("Transaction not found - it might be too fresh for the RPC", { signature });
      throw new Error(`Transaction ${signature} not found`);
    }

    // Pass the parsed transaction to the indexer for decoding
    await indexer.processTransaction(tx);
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

export const transactionIngestionQueue = new TransactionIngestionQueue();
