import Redis from "ioredis";
import { RateLimiterRedis, RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import { logger } from "@zephyr/core";
import { NextFunction, Request, Response } from "express";

const rawUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
// ── Robustness Fix: Trim and Validate URL ──────────────────────────────
const redisUrl = rawUrl.trim().replace(/^['"]|['"]$/g, "");

export interface RateLimiterConfig {
  keyPrefix: string;
  points: number;
  duration: number;
  blockDuration?: number;
}

class RedisRateLimiterService {
  private redisClient: Redis;
  private limiters: Map<string, RateLimiterRedis | RateLimiterMemory> = new Map();
  private insuranceLimiters: Map<string, RateLimiterMemory> = new Map();
  private isConnected: boolean = false;
  private useMemoryOnly =
    (process.env.NODE_ENV === "development" || !process.env.REDIS_URL) &&
    (process.env.REDIS_USE_MEMORY_ONLY === "true" ||
      redisUrl.includes("upstash.io") ||
      !process.env.REDIS_URL);

  // Circuit Breaker for Redis
  private isRedisDown = false;
  private lastRedisError = 0;
  private redisRetryInterval = 30000; // 30s

  constructor() {
    const isTls = redisUrl.startsWith("rediss://");

    this.redisClient = new Redis(redisUrl, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: null,
      tls: isTls ? { rejectUnauthorized: false } : undefined,
      family: 4,
      retryStrategy: (times) => {
        if (this.isRedisDown) return this.redisRetryInterval;
        return Math.min(times * 2000, 30000);
      },
    });

    if (!this.useMemoryOnly) {
      this.redisClient.on("connect", () => {
        this.isConnected = true;
        this.isRedisDown = false;
        logger.info("Redis Rate Limiter Connected");
      });

      this.redisClient.on("error", (err) => {
        this.handleError(err);
      });
    } else {
      logger.info("Redis Rate Limiter: Running in MEMORY ONLY mode (Development)");
    }
  }

  private handleError(err: any) {
    this.isConnected = false;
    const msg = err?.message || String(err);
    const isLimitError = msg.includes("max requests limit exceeded");
    const isConnReset = msg.includes("ECONNRESET") || msg.includes("Socket closed");

    if (!this.isRedisDown) {
      if (isLimitError || isConnReset) {
        logger.warn("Redis Rate Limiter: Connection issue. Using in-memory fallback.", {
          error: isLimitError ? "Limit Exceeded" : "Connection Reset",
        });
      } else {
        logger.error("Redis Rate Limiter Error:", err);
      }
      this.isRedisDown = true;
      this.lastRedisError = Date.now();
    }
  }

  private checkHealth(): boolean {
    if (this.useMemoryOnly) return false; // Force fallback to insurance (memory)
    if (this.isRedisDown) {
      const now = Date.now();
      if (now - this.lastRedisError > this.redisRetryInterval) {
        this.isRedisDown = false;
        return true;
      }
      return false;
    }
    return true;
  }

  public async connect(): Promise<void> {
    if (this.useMemoryOnly) return;
    if (!this.isConnected && !this.isRedisDown) {
      try {
        await this.redisClient.connect();
      } catch (err) {
        this.handleError(err);
      }
    }
  }

  public createLimiter(
    name: string,
    config: RateLimiterConfig,
  ): RateLimiterRedis | RateLimiterMemory {
    const insuranceLimiter = new RateLimiterMemory({
      points: config.points,
      duration: config.duration,
      blockDuration: config.blockDuration ?? 0,
    });

    if (this.useMemoryOnly) {
      this.limiters.set(name, insuranceLimiter);
      return insuranceLimiter;
    }

    const limiter = new RateLimiterRedis({
      storeClient: this.redisClient,
      keyPrefix: config.keyPrefix,
      points: config.points,
      duration: config.duration,
      blockDuration: config.blockDuration ?? 0,
      insuranceLimiter,
    });

    this.limiters.set(name, limiter);
    this.insuranceLimiters.set(name, insuranceLimiter);

    logger.debug(`Rate limiter '${name}' initialized (Redis + Memory fallback)`);
    return limiter;
  }

  public getLimiter(name: string): RateLimiterRedis | RateLimiterMemory | undefined {
    return this.limiters.get(name);
  }

  public middleware(
    limiter: RateLimiterRedis | RateLimiterMemory | undefined,
    customKeyGenerator?: (req: Request) => string,
  ) {
    return async (req: Request, res: Response, next: NextFunction) => {
      if (!limiter) return next();

      const key = customKeyGenerator ? customKeyGenerator(req) : this.defaultKeyGenerator(req);

      // ── Circuit Breaker / Memory Mode Check ──
      if (this.useMemoryOnly || !this.checkHealth() || !this.isConnected) {
        // If we are in memory mode, 'limiter' is already a RateLimiterMemory
        // If we are falling back, we use the insurance limiter
        const insurance = this.useMemoryOnly
          ? (limiter as RateLimiterMemory)
          : this.insuranceLimiters.get(
              Array.from(this.limiters.entries()).find(([, v]) => v === limiter)?.[0] || "",
            );

        if (insurance) {
          try {
            await insurance.consume(key);
            return next();
          } catch (rej: any) {
            return this.handleLimitExceeded(rej, res, this.getPoints(limiter));
          }
        }
        return next();
      }

      try {
        const result: RateLimiterRes = await (limiter as RateLimiterRedis).consume(key);
        res.setHeader("X-RateLimit-Limit", this.getPoints(limiter));
        res.setHeader("X-RateLimit-Remaining", result.remainingPoints);
        res.setHeader(
          "X-RateLimit-Reset",
          new Date(Date.now() + result.msBeforeNext).toISOString(),
        );
        next();
      } catch (rejRes: any) {
        if (rejRes instanceof Error) {
          this.handleError(rejRes);
          return next();
        }
        return this.handleLimitExceeded(rejRes, res, this.getPoints(limiter));
      }
    };
  }

  private handleLimitExceeded(rejRes: any, res: Response, points: number) {
    const retryAfter = Math.round(rejRes.msBeforeNext / 1000) || 1;
    res.setHeader("Retry-After", retryAfter);
    res.setHeader("X-RateLimit-Limit", points);
    res.setHeader("X-RateLimit-Remaining", 0);

    return res.status(429).json({
      error: "RATE_LIMIT_EXCEEDED",
      message: "Too many requests. Please try again later.",
      retryAfter,
    });
  }

  private getPoints(limiter: RateLimiterRedis | RateLimiterMemory): number {
    return (limiter as any).points || 100;
  }

  private defaultKeyGenerator(req: Request): string {
    const user = (req as any).user;
    if (user?.walletAddress) {
      return `wallet:${user.walletAddress}`;
    }
    return `ip:${req.ip || "unknown"}`;
  }

  public async getRemainingPoints(limiterName: string, key: string): Promise<number | null> {
    const limiter = this.limiters.get(limiterName);
    if (!limiter) return null;

    try {
      const result = await limiter.get(key);
      return result?.remainingPoints ?? null;
    } catch (error) {
      logger.error("Failed to get remaining points:", error);
      return null;
    }
  }

  public async blockKey(limiterName: string, key: string, seconds: number): Promise<void> {
    const limiter = this.limiters.get(limiterName);
    if (!limiter) return;

    try {
      await limiter.block(key, seconds);
      logger.info(`Blocked key: ${key} for ${seconds}s`);
    } catch (error) {
      logger.error("Failed to block key:", error);
    }
  }

  public async resetKey(limiterName: string, key: string): Promise<void> {
    const limiter = this.limiters.get(limiterName);
    if (!limiter) return;

    try {
      await limiter.delete(key);
      logger.info(`Reset rate limit for key: ${key}`);
    } catch (error) {
      logger.error("Failed to reset key:", error);
    }
  }

  public async disconnect(): Promise<void> {
    await this.redisClient.quit();
    this.isConnected = false;
    this.limiters.clear();
    this.insuranceLimiters.clear();
    logger.info("Redis Rate Limiter Disconnected");
  }
}

export const rateLimiterService = new RedisRateLimiterService();

export const RATE_LIMITER_CONFIGS = {
  GLOBAL: {
    keyPrefix: "rl_global",
    points: 100,
    duration: 60,
  },
  AUTH: {
    keyPrefix: "rl_auth",
    points: 10,
    duration: 900,
    blockDuration: 300,
  },
  SYNC: {
    keyPrefix: "rl_sync",
    points: 30,
    duration: 300,
    blockDuration: 60,
  },
  PROFILE: {
    keyPrefix: "rl_profile",
    points: 20,
    duration: 60,
  },
  WALLET: {
    keyPrefix: "rl_wallet",
    points: 10,
    duration: 900,
  },
  SEARCH: {
    keyPrefix: "rl_search",
    points: 30,
    duration: 60,
  },
} as const;
