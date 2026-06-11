import { logger } from "@zephyr/core";
import { redisClient } from "../config/redis";

export interface CacheOptions {
  ttl: number;
  keyPrefix: string;
}

export interface CacheResult<T> {
  data: T | null;
  cached: boolean;
  key: string;
  stale?: boolean;
}

class RedisCachingService {
  private defaultTTL = 60;
  private cachePrefix = "cache:";

  // L1 In-memory Cache to reduce Redis hits
  private l1Cache = new Map<string, { data: any; expiresAt: number }>();
  private l1TTL = 120; // 2 minutes to reduce Redis hits
  private isDev = process.env.NODE_ENV === "development";
  private isQuotaLimited = process.env.REDIS_URL?.includes("upstash.io");

  // Circuit Breaker for Redis
  private isRedisDown = false;
  private lastRedisError = 0;
  private redisRetryInterval = 30000; // Retry Redis after 30s if down

  private checkRedisHealth() {
    if (this.isRedisDown) {
      const now = Date.now();
      if (now - this.lastRedisError > this.redisRetryInterval) {
        this.isRedisDown = false;
        logger.info("Redis Caching: Attempting to resume Redis operations...");
      }
    }
    return !this.isRedisDown;
  }

  private handleRedisError(error: any) {
    this.isRedisDown = true;
    this.lastRedisError = Date.now();

    // Check for specific Upstash/Redis limits
    const errorMsg = error?.message || String(error);
    if (errorMsg.includes("max requests limit exceeded")) {
      logger.warn("Redis Caching: Monthly request limit exceeded. Falling back to L1 and DB.");
    } else {
      logger.error("Redis Caching Error:", error);
    }
  }

  private getL1<T>(key: string): T | null {
    const cached = this.l1Cache.get(key);
    if (cached) {
      if (Date.now() < cached.expiresAt) {
        logger.debug(`Cache L1 HIT: ${key}`);
        return cached.data as T;
      }
      this.l1Cache.delete(key);
    }
    return null;
  }

  private setL1<T>(key: string, data: T, ttl: number = this.l1TTL) {
    this.l1Cache.set(key, {
      data,
      expiresAt: Date.now() + ttl * 1000,
    });

    // Periodically clean up L1 cache if it grows too large
    if (this.l1Cache.size > 1000) {
      const now = Date.now();
      for (const [k, v] of this.l1Cache.entries()) {
        if (now > v.expiresAt) this.l1Cache.delete(k);
      }
    }
  }

  public async get<T>(key: string): Promise<CacheResult<T>> {
    // 1. Check L1 first
    const l1Data = this.getL1<T>(key);
    if (l1Data !== null) {
      return { data: l1Data, cached: true, key };
    }

    // 2. Check Redis (L2) if available
    if (!this.checkRedisHealth() || redisClient.status !== "ready") {
      return { data: null, cached: false, key };
    }

    try {
      const cached = await redisClient.get(key);
      if (cached) {
        const data = JSON.parse(cached) as T;

        // Populate L1
        this.setL1(key, data);

        logger.debug(`Cache L2 HIT: ${key}`);
        return {
          data,
          cached: true,
          key,
        };
      }
      logger.debug(`Cache MISS: ${key}`);
      return { data: null, cached: false, key };
    } catch (error) {
      this.handleRedisError(error);
      return { data: null, cached: false, key };
    }
  }

  public async set<T>(key: string, data: T, ttl: number = this.defaultTTL): Promise<boolean> {
    // 1. Set L1
    this.setL1(key, data, Math.min(ttl, this.l1TTL));

    // 2. Set Redis if available
    if (!this.checkRedisHealth() || redisClient.status !== "ready") {
      return false;
    }

    try {
      const serialized = JSON.stringify(data);
      await redisClient.set(key, serialized, "EX", ttl);
      logger.debug(`Cache L2 SET: ${key} (TTL: ${ttl}s)`);
      return true;
    } catch (error) {
      this.handleRedisError(error);
      return false;
    }
  }

  public async delete(key: string): Promise<boolean> {
    this.l1Cache.delete(key);

    if (!this.checkRedisHealth()) return true;

    try {
      await redisClient.del(key);
      logger.debug(`Cache DELETE: ${key}`);
      return true;
    } catch (error) {
      this.handleRedisError(error);
      return false;
    }
  }

  public async deletePattern(pattern: string): Promise<number> {
    // Clear matching L1 keys
    let l1Count = 0;
    const fullPattern = `${this.cachePrefix}${pattern}`;
    for (const key of this.l1Cache.keys()) {
      if (key.startsWith(fullPattern)) {
        this.l1Cache.delete(key);
        l1Count++;
      }
    }

    if (!this.checkRedisHealth()) return l1Count;

    // Optimization: Skip expensive Redis pattern deletes for non-critical caches in dev
    // especially if it's a broad wildcard like '*'
    if (this.isQuotaLimited && (pattern === "*" || pattern === "")) {
      logger.debug("Redis Caching: Skipping broad pattern delete to save quota");
      return l1Count;
    }

    try {
<<<<<<< HEAD
      // Use SCAN (cursor-based) instead of KEYS (O(N) full keyspace scan)
      const matchedKeys: string[] = [];
      let cursor = "0";
      const prefix = `${this.cachePrefix}${pattern}`;
      do {
        const [nextCursor, keys] = await redisClient.scan(cursor, "MATCH", `${prefix}*`, "COUNT", 100);
        cursor = nextCursor;
        matchedKeys.push(...keys.map((k) => String(k)));
      } while (cursor !== "0");

      if (matchedKeys.length > 0) {
        await redisClient.del(matchedKeys);
        logger.debug(
          `Cache DELETE pattern: ${pattern}* (${matchedKeys.length} keys, ${l1Count} L1)`,
        );
      }
      return matchedKeys.length;
=======
      // Use KEYS only for specific patterns
      const keys = await redisClient.keys(`${this.cachePrefix}${pattern}*`);
      if (keys.length > 0) {
        const stringKeys = keys.map((k) => String(k));
        await redisClient.del(stringKeys);
        logger.debug(
          `Cache DELETE pattern: ${pattern}* (${stringKeys.length} keys, ${l1Count} L1)`,
        );
      }
      return keys.length;
>>>>>>> a8d76fb77d9cbbcd0171a1154f871f8b98260ce0
    } catch (error) {
      this.handleRedisError(error);
      return 0;
    }
  }

  public async exists(key: string): Promise<boolean> {
    if (this.l1Cache.has(key)) return true;

<<<<<<< HEAD
    const result = await this.get(key);
    return result.data !== null;
=======
    if (!this.checkRedisHealth()) return false;

    try {
      return (await redisClient.exists(key)) === 1;
    } catch (error) {
      this.handleRedisError(error);
      return false;
    }
>>>>>>> a8d76fb77d9cbbcd0171a1154f871f8b98260ce0
  }

  public async invalidateModel(modelName: string): Promise<number> {
    return this.deletePattern(`${modelName}:`);
  }

  public buildKey(prefix: string, ...parts: (string | number)[]): string {
    return `${this.cachePrefix}${prefix}:${parts.join(":")}`;
  }

  public async wrap<T>(
    key: string,
    fetcher: () => Promise<T>,
    ttl: number = this.defaultTTL,
    swr: boolean = false,
  ): Promise<CacheResult<T>> {
    const cached = await this.get<any>(key);

    if (cached.data !== null) {
      // Handle SWR payload
      if (swr && cached.data._swr) {
        const age = (Date.now() - cached.data.cachedAt) / 1000;

        if (age > ttl) {
          // Data is stale. Trigger background fetch, but return stale data immediately.
          logger.debug(
            `Cache SWR Background Triggered: ${key} (Age: ${age.toFixed(1)}s, Soft TTL: ${ttl}s)`,
          );

          fetcher()
            .then(async (freshData) => {
              if (freshData) {
                // Store with hard TTL (e.g. 24 hours)
                const hardTtl = 86400;
                await this.set(key, { _swr: true, cachedAt: Date.now(), data: freshData }, hardTtl);
              }
            })
            .catch((err) => logger.error(`Cache SWR background fetch error for ${key}:`, err));

          return { data: cached.data.data, cached: true, key, stale: true };
        }

        // Data is still fresh
        return { data: cached.data.data, cached: true, key, stale: false };
      }

      // Handle standard cache payload
      return { data: cached.data, cached: true, key };
    }

    // Cache miss, compute synchronously
    logger.debug(`Cache MISS (Computing): ${key}`);
    const data = await fetcher();
    if (data) {
      if (swr) {
        const hardTtl = 86400; // 24 hours hard TTL
        await this.set(key, { _swr: true, cachedAt: Date.now(), data }, hardTtl);
      } else {
        await this.set(key, data, ttl);
      }
    }

    return { data, cached: false, key };
  }

  public async multiGet<T>(keys: string[]): Promise<(T | null)[]> {
    if (keys.length === 0) return [];

    // Partially serve from L1 if possible?
    // For simplicity, if ANY key is missing in L1, we hit L2 for the whole batch
    // but that's inefficient. Let's just do a basic health check for now.

    if (!this.checkRedisHealth()) {
      return keys.map(() => this.getL1<T>(this.cachePrefix + "manual")); // fallback to individual L1 checks would be better
    }

    try {
      const results = await redisClient.mget(keys);
      return results.map((r, i) => {
        if (r) {
          const data = JSON.parse(r.toString()) as T;
          this.setL1(keys[i], data);
          return data;
        }
        return null;
      });
    } catch (error) {
      this.handleRedisError(error);
      return keys.map(() => null);
    }
  }

  public async multiSet<T>(entries: { key: string; data: T; ttl: number }[]): Promise<boolean> {
    if (entries.length === 0) return true;

    // Set all in L1
    for (const entry of entries) {
      this.setL1(entry.key, entry.data, Math.min(entry.ttl, this.l1TTL));
    }

    if (!this.checkRedisHealth()) {
      return false;
    }

    try {
      const multi = redisClient.multi();
      for (const entry of entries) {
        multi.setex(entry.key, entry.ttl, JSON.stringify(entry.data));
      }
      await multi.exec();
      logger.debug(`Cache L2 multiSet: ${entries.length} keys`);
      return true;
    } catch (error) {
      this.handleRedisError(error);
      return false;
    }
  }

  public async invalidateUser(userId: string): Promise<void> {
    await Promise.all([
      this.deletePattern(`user:${userId}`),
      this.deletePattern(`vaults:${userId}`),
<<<<<<< HEAD
=======
      this.deletePattern(`leaderboard:*`),
>>>>>>> a8d76fb77d9cbbcd0171a1154f871f8b98260ce0
    ]);
  }

  public async invalidateTrades(): Promise<void> {
    await Promise.all([
      this.deletePattern("trades:recent"),
      this.deletePattern("trades:top"),
      this.deletePattern("trades:firstCallers"),
    ]);
    logger.debug("Cache invalidated: all trade-related caches");
  }

  public async invalidateVault(vaultPda: string): Promise<void> {
<<<<<<< HEAD
    await this.deletePattern(`vault:${vaultPda}`);
=======
    await Promise.all([
      this.deletePattern(`vault:${vaultPda}`),
      this.deletePattern(`leaderboard:*`),
    ]);
>>>>>>> a8d76fb77d9cbbcd0171a1154f871f8b98260ce0
  }

  public async invalidateAll(): Promise<number> {
    return this.deletePattern("*");
  }

  // ── Trader Search Tracking (Top 10)

  public async incrementTraderSearch(displayName: string): Promise<void> {
    const key = "search:traders";
    try {
      // Increment score for this trader
      await redisClient.zincrby(key, 1, displayName);
      // Keep only top 10 most searched
      // Note: Redis Sorted Sets are ordered by score (ascending).
      // ZREMRANGEBYRANK removes elements by rank.
      // To keep TOP 10, we want to remove from the bottom.
      // If we have 11 items, items 0 to (total-11) should be removed.
      // But we can just use a negative range: ZREMRANGEBYRANK key 0 -11
      await redisClient.zremrangebyrank(key, 0, -11);
      logger.debug(`Incremented search count for trader: ${displayName}`);
    } catch (error) {
      logger.error("Error incrementing trader search count:", error);
    }
  }

  public async getTopSearchedTraders(): Promise<string[]> {
    const key = "search:traders";
    try {
      // ZRANGE with REV returns highest scores first
      const traders = await redisClient.zrevrange(key, 0, 9);
      return traders.map((t) => String(t));
    } catch (error) {
      logger.error("Error getting top searched traders:", error);
      return [];
    }
  }
}

export const cachingService = new RedisCachingService();

export const CACHE_KEYS = {
  LEADERBOARD: (period: string) => `leaderboard:${period}`,
  MARKET_STATS: "market:stats",
  SOL_PRICE: "sol:price",
  TRENDING_TOKENS: "trending:tokens",
  USER_PROFILE: (userId: string) => `user:${userId}:profile`,
  USER_VAULTS: (userId: string) => `user:${userId}:vaults`,
  VAULT: (vaultPda: string) => `vault:${vaultPda}`,
  MASTER_AUM: (masterId: string) => `master:${masterId}:aum`,
  TOP_TRADES: "trades:top",
  FIRST_CALLERS: "trades:firstCallers",
  RECENT_TRADES: "trades:recent",
} as const;

export const CACHE_TTL = {
  LEADERBOARD: 600, // 10 minutes
  MARKET_STATS: 120, // 2 minutes
  SOL_PRICE: 60, // 1 minute
  TRENDING_TOKENS: 600, // 10 minutes
  USER_PROFILE: 300, // 5 minutes
  USER_VAULTS: 120, // 2 minutes
  VAULT: 120, // 2 minutes
  MASTER_AUM: 300, // 5 minutes
  TOP_TRADES: 60, // 1 minute
  FIRST_CALLERS: 60, // 1 minute
  RECENT_TRADES: 120, // 2 minutes
  VAULT_ACTIVITIES: 60, // 1 minute
  SOCIAL_FEED: 120, // 2 minutes
} as const;
