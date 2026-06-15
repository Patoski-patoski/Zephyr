import { Job } from "bullmq";
import {
  QueueService,
  logger,
  solanaService,
  fetchParsedTransaction,
} from "@zephyr/core";
import { indexer } from "./IndexerService";

const log = logger.child({ module: "TransactionIngestionQueue" });

export interface TransactionIngestionJobData {
  signature: string;
  slot: number;
}

/**
 * TransactionIngestionQueue handles the fetching of parsed transactions from RPC.
 * Uses rate-limited RPC calls with automatic 429 retry and exponential backoff.
 */
class TransactionIngestionQueue {
  private queue = QueueService.createQueue<TransactionIngestionJobData>(
    "transaction-ingestion",
  );
  private worker = QueueService.createWorker<TransactionIngestionJobData>(
    "transaction-ingestion",
    async (job: Job<TransactionIngestionJobData>) => {
      await this.processTransaction(job);
    },
    {
      concurrency: 3,
      limiter: {
        max: 8,
        duration: 1000,
      },
    },
  );

  constructor() {
    this.worker.on("failed", (job, err) => {
      log.error(`❌ Transaction ingestion failed for ${job?.data.signature}`, {
        error: err.message,
        attempts: job?.attemptsMade,
      });
    });
  }

  public async addJob(data: TransactionIngestionJobData) {
    await this.queue.add(`tx-${data.signature}`, data);
  }

  private async processTransaction(job: Job<TransactionIngestionJobData>) {
    const { signature } = job.data;
    const connection = solanaService.getConnection();

    const tx = await fetchParsedTransaction(connection, signature);

    if (!tx) {
      log.debug("Transaction not found - it might be too fresh for the RPC", {
        signature,
      });
      throw new Error(`Transaction ${signature} not found`);
    }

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
