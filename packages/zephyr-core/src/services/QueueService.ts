import { Queue, Worker, QueueOptions, WorkerOptions, Processor, ConnectionOptions, Job } from "bullmq";
import { Redis } from "ioredis";
import { logger } from "../index";

const log = logger.child({ module: "QueueService" });

/**
 * QueueService provides a standardized way to manage BullMQ queues and workers.
 * Includes a Local Fallback mechanism to keep the app running if Redis is down.
 */
export class QueueService {
  private static sharedClient: Redis | null = null;
  private static isRedisDown = false;
  private static lastRedisError = 0;
  private static redisRetryInterval = 30000; // 30s
  
  // Local Fallback: Map of queue names to their registered processors
  private static localProcessors = new Map<string, Processor<any>>();

  public static isHealthy(): boolean {
    if (this.isRedisDown) {
      const now = Date.now();
      if (now - this.lastRedisError > this.redisRetryInterval) {
        this.isRedisDown = false;
        log.info("QueueService: Attempting to resume Redis operations...");
        return true;
      }
      return false;
    }
    return true;
  }

  public static handleRedisError(err: any) {
    const msg = err?.message || String(err);
    const isLimitError = msg.includes("max requests limit exceeded");
    const isDnsError = msg.includes("ENOTFOUND");

    if (!this.isRedisDown) {
      if (isLimitError || isDnsError) {
        log.warn("QueueService: Redis connection issue detected. Entering circuit-breaker mode.", { 
          error: isLimitError ? "Monthly request limit exceeded" : "DNS lookup failed" 
        });
      } else {
        log.error("QueueService: Redis error:", err);
      }
      this.isRedisDown = true;
      this.lastRedisError = Date.now();
    }
  }

  /**
   * Get Redis connection options.
   */
  public static getConnectionOptions(): ConnectionOptions {
    const retryStrategy = (times: number) => {
      if (!this.isHealthy()) return this.redisRetryInterval;
      return Math.min(times * 1000, 30000); // Increased retry delay
    };

    const redisUrl = process.env.REDIS_URL;
    if (redisUrl) {
      try {
        const sanitizedUrl = redisUrl.trim().replace(/^['"]|['"]$/g, "");
        const url = new URL(sanitizedUrl);
        // Force IPv4 if localhost is used
        const host = url.hostname === "localhost" ? "127.0.0.1" : url.hostname;
        
        return {
          host,
          port: parseInt(url.port || "6379"),
          username: url.username || undefined,
          password: url.password || undefined,
          tls: url.protocol === "rediss:" ? {} : undefined,
          maxRetriesPerRequest: null,
          retryStrategy,
          connectTimeout: 10000,
          lazyConnect: true,
          family: 4, // Force IPv4
          keepAlive: 30000,
        };
      } catch (e) {
        log.error("Invalid REDIS_URL", { redisUrl });
      }
    }

    return {
      host: process.env.REDIS_HOST || "127.0.0.1",
      port: parseInt(process.env.REDIS_PORT || "6379"),
      password: process.env.REDIS_PASSWORD,
      maxRetriesPerRequest: null,
      retryStrategy,
      connectTimeout: 5000,
      lazyConnect: true,
      family: 4, // Force IPv4
    };
  }

  /**
   * Get or create a shared Redis client for Queues.
   */
  private static getSharedClient(): Redis {
    if (!this.sharedClient) {
      const options = this.getConnectionOptions();
      this.sharedClient = new Redis(options as any);
      // Suppress unhandled error logging
      this.sharedClient.on("error", (err) => this.handleRedisError(err));
    }
    return this.sharedClient;
  }

  /**
   * Create a new BullMQ Queue with optimized defaults and Local Fallback.
   */
  public static createQueue<T = any>(name: string, options: Partial<QueueOptions> = {}) {
    const connection = this.getSharedClient();
    
    const queue = new Queue<T>(name, {
      connection,
      defaultJobOptions: {
        removeOnComplete: true,
        removeOnFail: { age: 24 * 3600 },
        attempts: 3,
        backoff: { type: "exponential", delay: 1000 },
        ...options.defaultJobOptions,
      },
      ...options,
    });

    queue.on("error", (err) => this.handleRedisError(err));

    // Wrap the add method to provide local fallback
    const originalAdd = queue.add.bind(queue);
    queue.add = (async (jobName: string, data: T, opts?: any) => {
      // If Redis is known to be down, or if the add fails, use local fallback
      if (!this.isHealthy()) {
        return this.executeLocally(name, jobName, data);
      }

      try {
        return await originalAdd(jobName, data, opts);
      } catch (err) {
        this.handleRedisError(err);
        return this.executeLocally(name, jobName, data);
      }
    }) as any;

    return queue;
  }

  /**
   * Create a new BullMQ Worker. Registers the processor for Local Fallback.
   */
  public static createWorker<T = any>(
    name: string,
    processor: Processor<T>,
    options: Partial<WorkerOptions> = {}
  ) {
    // Register for local fallback
    this.localProcessors.set(name, processor);

    const connectionOptions = this.getConnectionOptions();
    const workerClient = new Redis(connectionOptions as any);
    workerClient.on("error", (err) => this.handleRedisError(err));

    const worker = new Worker<T>(name, processor, {
      connection: workerClient,
      concurrency: 50,
      drainDelay: 1,
      ...options,
    });

    worker.on("error", (err) => this.handleRedisError(err));

    return worker;
  }

  /**
   * Executes a job locally without Redis.
   */
  private static async executeLocally(queueName: string, jobName: string, data: any): Promise<any> {
    const processor = this.localProcessors.get(queueName);
    if (!processor) {
      log.warn(`Local execution skipped: No processor registered for queue ${queueName}`);
      return { id: "local-skipped" };
    }

    log.debug(`Executing job locally (Redis Fallback): ${queueName}/${jobName}`);

    // Create a mock Job object
    const mockJob = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: jobName,
      data,
      attemptsMade: 0,
      timestamp: Date.now(),
    } as Job;

    // Execute in background
    setImmediate(async () => {
      try {
        if (typeof processor === "function") {
          await processor(mockJob);
        } else {
          // Processor is a path to a file (not supported in simple local fallback yet)
          log.warn(`Local execution skipped: String-based processors not supported in fallback`);
        }
      } catch (err) {
        log.error(`Local execution failed for ${queueName}/${jobName}`, { error: (err as Error).message });
      }
    });

    return mockJob;
  }
}


