import Redis from "ioredis";
import { RateLimiterRedis, RateLimiterMemory, RateLimiterRes } from "rate-limiter-flexible";
import { logger } from "@zephyr/core";
import { NextFunction, Request, Response } from "express";

const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";

export interface RateLimiterConfig {
  keyPrefix: string;
  points: number;
  duration: number;
  blockDuration?: number;
}

class RedisRateLimiterService {
  private redisClient: Redis;
  private limiters: Map<string, RateLimiterRedis> = new Map();
  private insuranceLimiters: Map<string, RateLimiterMemory> = new Map();
  private isConnected: boolean = false;

  constructor() {
    this.redisClient = new Redis(redisUrl, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => {
        if (times > 3) {
          logger.error("Redis rate limiter: Max retries reached");
          return null;
        }
        return Math.min(times * 100, 3000);
      },
    });

    this.redisClient.on("connect", () => {
      this.isConnected = true;
      logger.info("Redis Rate Limiter Connected");
    });

    this.redisClient.on("error", (err) => {
      logger.error("Redis Rate Limiter Error:", err);
      this.isConnected = false;
    });
  }

  public async connect(): Promise<void> {
    if (!this.isConnected) {
      await this.redisClient.connect();
    }
  }

  public createLimiter(name: string, config: RateLimiterConfig): RateLimiterRedis {
    const insuranceLimiter = new RateLimiterMemory({
      points: config.points,
      duration: config.duration,
      blockDuration: config.blockDuration ?? 0,
    });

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

    logger.info(
      `Rate limiter '${name}' created: ${config.points} requests per ${config.duration}s`
    );

    return limiter;
  }

  public getLimiter(name: string): RateLimiterRedis | undefined {
    return this.limiters.get(name);
  }

  public middleware(
    limiter: RateLimiterRedis | undefined,
    customKeyGenerator?: (req: Request) => string
  ) {
    return async (req: Request, res: Response, next: NextFunction) => {
      if (!limiter) {
        next();
        return;
      }

      const key = customKeyGenerator
        ? customKeyGenerator(req)
        : this.defaultKeyGenerator(req);

      if (!limiter) {
        next();
        return;
      }

      try {
        const result: RateLimiterRes = await limiter.consume(key);

        res.setHeader("X-RateLimit-Limit", limiter.points);
        res.setHeader("X-RateLimit-Remaining", result.remainingPoints);
        res.setHeader(
          "X-RateLimit-Reset",
          new Date(Date.now() + result.msBeforeNext).toISOString()
        );

        next();
      } catch (rejRes: any) {
        if (rejRes instanceof Error) {
          logger.error("Rate limiter error:", rejRes);
          next();
          return;
        }

        const retryAfter = Math.round(rejRes.msBeforeNext / 1000) || 1;

        logger.warn(
          `Rate limit exceeded for key: ${key}, retry after: ${retryAfter}s`
        );

        res.setHeader("Retry-After", retryAfter);
        res.setHeader("X-RateLimit-Limit", limiter.points);
        res.setHeader("X-RateLimit-Remaining", 0);

        return res.status(429).json({
          error: "RATE_LIMIT_EXCEEDED",
          message: "Too many requests. Please try again later.",
          retryAfter,
        });
      }
    };
  }

  private defaultKeyGenerator(req: Request): string {
    const user = (req as any).user;
    if (user?.walletAddress) {
      return `wallet:${user.walletAddress}`;
    }
    return `ip:${req.ip || "unknown"}`;
  }

  public async getRemainingPoints(
    limiterName: string,
    key: string
  ): Promise<number | null> {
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