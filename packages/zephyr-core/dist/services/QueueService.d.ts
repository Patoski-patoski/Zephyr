import { Queue, Worker, QueueOptions, WorkerOptions, Processor, ConnectionOptions } from "bullmq";
/**
 * QueueService provides a standardized way to manage BullMQ queues and workers.
 * It centralizes Redis connection logic and provides helper methods for
 * high-performance queueing.
 */
export declare class QueueService {
    private static redisConnection;
    /**
     * Get or create a shared Redis connection for BullMQ.
     */
    static getRedisConnection(): ConnectionOptions;
    /**
     * Create a new BullMQ Queue with optimized defaults.
     */
    static createQueue<T = any>(name: string, options?: Partial<QueueOptions>): Queue<T, any, string, T extends import("bullmq").Job<infer D, any, any> ? D : T, T extends import("bullmq").Job<any, infer R, any> ? R : any, T extends import("bullmq").Job<any, any, infer N extends string> ? N : string>;
    /**
     * Create a new BullMQ Worker with optimized defaults for low latency.
     */
    static createWorker<T = any>(name: string, processor: Processor<T>, options?: Partial<WorkerOptions>): Worker<T, any, string>;
}
