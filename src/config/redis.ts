import Redis from "ioredis";
import { logger } from "@zephyr/core";

const rawUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
// ── Robustness Fix: Trim and Validate URL ──────────────────────────────
const redisUrl = rawUrl.trim().replace(/^['"]|['"]$/g, "");

const isTls = redisUrl.startsWith("rediss://");

export const redisClient = new Redis(redisUrl, {
  lazyConnect: true, // Don't block startup
  maxRetriesPerRequest: null, // Recommended for stability
  enableOfflineQueue: false, // Don't buffer if down
  connectTimeout: 10000,
  family: 4, // Force IPv4 to avoid localhost resolving to ::1 and causing resets
  tls: isTls ? {
    rejectUnauthorized: false, // Essential for most managed Redis
  } : undefined,
  retryStrategy: (times) => {
    // Exponential backoff with a cap, starting slower to avoid hammering
    const delay = Math.min(times * 2000, 30000);
    return delay;
  },
  // Keep-alive settings
  keepAlive: 30000, // Increase to be less chatty
});

let isRedisHealthy = true;

redisClient.on("error", (err) => {
  const msg = err?.message || String(err);
  const isConnIssue = msg.includes("ECONNRESET") || msg.includes("Socket closed") || msg.includes("ETIMEDOUT");

  if (isRedisHealthy || !isConnIssue) {
    if (isConnIssue) {
      logger.warn("Redis: Connection reset. Automatic reconnection in progress...");
    } else {
      logger.error("Redis Client Error", err);
    }
    isRedisHealthy = false;
  }
});

redisClient.on("connect", () => {
  isRedisHealthy = true;
  logger.info("Redis Client Connected");
});

redisClient.on("ready", () => {
  logger.info("Redis Client Ready (Protocol handshake complete)");
});

export const connectRedis = async () => {
  if (redisClient.status === "wait" || redisClient.status === "end") {
    try {
      await redisClient.connect();
    } catch (err) {
      // Handled by error listener
    }
  }
};
