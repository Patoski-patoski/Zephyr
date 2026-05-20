import { Queue, Worker, QueueOptions, WorkerOptions, Processor, ConnectionOptions, Job } from "bullmq";
/**
 * QueueService provides a standardized way to manage BullMQ queues and workers.
 * Includes a Local Fallback mechanism to keep the app running if Redis is down.
 */
export declare class QueueService {
    private static sharedClient;
    private static isRedisDown;
    private static lastRedisError;
    private static redisRetryInterval;
    private static localProcessors;
    static isHealthy(): boolean;
    static handleRedisError(err: any): void;
    /**
     * Get Redis connection options.
     */
    static getConnectionOptions(): ConnectionOptions;
    /**
     * Get or create a shared Redis client for Queues.
     */
    private static getSharedClient;
    /**
     * Create a new BullMQ Queue with optimized defaults and Local Fallback.
     */
    static createQueue<T = any>(name: string, options?: Partial<QueueOptions>): Queue<T, any, string, T extends Job<infer D, any, any> ? D : T, T extends Job<any, infer R, any> ? R : any, T extends Job<any, any, infer N extends string> ? N : string>;
    /**
     * Create a new BullMQ Worker. Registers the processor for Local Fallback.
     */
    static createWorker<T = any>(name: string, processor: Processor<T>, options?: Partial<WorkerOptions>): Worker<T, any, string>;
    /**
     * Executes a job locally without Redis.
     */
    private static executeLocally;
}
