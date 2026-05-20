"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QueueService = void 0;
const bullmq_1 = require("bullmq");
const ioredis_1 = require("ioredis");
const index_1 = require("../index");
const log = index_1.logger.child({ module: "QueueService" });
/**
 * QueueService provides a standardized way to manage BullMQ queues and workers.
 * Includes a Local Fallback mechanism to keep the app running if Redis is down.
 */
class QueueService {
    static isHealthy() {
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
    static handleRedisError(err) {
        const msg = err?.message || String(err);
        const isLimitError = msg.includes("max requests limit exceeded");
        const isDnsError = msg.includes("ENOTFOUND");
        if (!this.isRedisDown) {
            if (isLimitError || isDnsError) {
                log.warn("QueueService: Redis connection issue detected. Entering circuit-breaker mode.", {
                    error: isLimitError ? "Monthly request limit exceeded" : "DNS lookup failed"
                });
            }
            else {
                log.error("QueueService: Redis error:", err);
            }
            this.isRedisDown = true;
            this.lastRedisError = Date.now();
        }
    }
    /**
     * Get Redis connection options.
     */
    static getConnectionOptions() {
        const retryStrategy = (times) => {
            if (!this.isHealthy())
                return this.redisRetryInterval;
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
            }
            catch (e) {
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
    static getSharedClient() {
        if (!this.sharedClient) {
            const options = this.getConnectionOptions();
            this.sharedClient = new ioredis_1.Redis(options);
            // Suppress unhandled error logging
            this.sharedClient.on("error", (err) => this.handleRedisError(err));
        }
        return this.sharedClient;
    }
    /**
     * Create a new BullMQ Queue with optimized defaults and Local Fallback.
     */
    static createQueue(name, options = {}) {
        const connection = this.getSharedClient();
        const queue = new bullmq_1.Queue(name, {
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
        queue.add = (async (jobName, data, opts) => {
            // If Redis is known to be down, or if the add fails, use local fallback
            if (!this.isHealthy()) {
                return this.executeLocally(name, jobName, data);
            }
            try {
                return await originalAdd(jobName, data, opts);
            }
            catch (err) {
                this.handleRedisError(err);
                return this.executeLocally(name, jobName, data);
            }
        });
        return queue;
    }
    /**
     * Create a new BullMQ Worker. Registers the processor for Local Fallback.
     */
    static createWorker(name, processor, options = {}) {
        // Register for local fallback
        this.localProcessors.set(name, processor);
        const connectionOptions = this.getConnectionOptions();
        const workerClient = new ioredis_1.Redis(connectionOptions);
        workerClient.on("error", (err) => this.handleRedisError(err));
        const worker = new bullmq_1.Worker(name, processor, {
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
    static async executeLocally(queueName, jobName, data) {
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
        };
        // Execute in background
        setImmediate(async () => {
            try {
                if (typeof processor === "function") {
                    await processor(mockJob);
                }
                else {
                    // Processor is a path to a file (not supported in simple local fallback yet)
                    log.warn(`Local execution skipped: String-based processors not supported in fallback`);
                }
            }
            catch (err) {
                log.error(`Local execution failed for ${queueName}/${jobName}`, { error: err.message });
            }
        });
        return mockJob;
    }
}
exports.QueueService = QueueService;
QueueService.sharedClient = null;
QueueService.isRedisDown = false;
QueueService.lastRedisError = 0;
QueueService.redisRetryInterval = 30000; // 30s
// Local Fallback: Map of queue names to their registered processors
QueueService.localProcessors = new Map();
