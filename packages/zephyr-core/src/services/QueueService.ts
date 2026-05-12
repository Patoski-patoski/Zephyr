import { Queue, Worker, QueueOptions, WorkerOptions, Processor, ConnectionOptions } from "bullmq";
import { Redis } from "ioredis";
import { logger } from "../index";

const log = logger.child({ module: "QueueService" });

/**
 * QueueService provides a standardized way to manage BullMQ queues and workers.
 * It centralizes Redis connection logic and provides helper methods for 
 * high-performance queueing.
 */
export class QueueService {
  private static redisConnection: Redis | null = null;

  /**
   * Get or create a shared Redis connection for BullMQ.
   */
  public static getRedisConnection(): ConnectionOptions {
    // Support both REDIS_URL (standard) and individual REDIS_HOST/PORT/PASSWORD
    const redisUrl = process.env.REDIS_URL;
    if (redisUrl) {
      const url = new URL(redisUrl);
      return {
        host: url.hostname,
        port: parseInt(url.port || "6379"),
        username: url.username || undefined,
        password: url.password || undefined,
        tls: url.protocol === "rediss:" ? {} : undefined,
        maxRetriesPerRequest: null,
      };
    }

    return {
      host: process.env.REDIS_HOST || "localhost",
      port: parseInt(process.env.REDIS_PORT || "6379"),
      password: process.env.REDIS_PASSWORD,
      maxRetriesPerRequest: null,
    };
  }

  /**
   * Create a new BullMQ Queue with optimized defaults.
   */
  public static createQueue<T = any>(name: string, options: Partial<QueueOptions> = {}) {
    const connection = this.getRedisConnection();
    
    return new Queue<T>(name, {
      connection,
      defaultJobOptions: {
        removeOnComplete: true,
        removeOnFail: { age: 24 * 3600 }, // Keep failed jobs for 24 hours
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
        ...options.defaultJobOptions,
      },
      ...options,
    });
  }

  /**
   * Create a new BullMQ Worker with optimized defaults for low latency.
   */
  public static createWorker<T = any>(
    name: string,
    processor: Processor<T>,
    options: Partial<WorkerOptions> = {}
  ) {
    const connection = this.getRedisConnection();

    return new Worker<T>(name, processor, {
      connection,
      concurrency: 50,
      drainDelay: 1, // Minimize "sleep" time when queue is empty
      ...options,
    });
  }
}
