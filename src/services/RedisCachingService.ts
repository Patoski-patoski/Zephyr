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

  public async get<T>(key: string): Promise<CacheResult<T>> {
    try {
      const cached = await redisClient.get(key);
      if (cached) {
        const parsed = typeof cached === "string" ? cached : String(cached);
        logger.debug(`Cache HIT: ${key}`);
        return {
          data: JSON.parse(parsed) as T,
          cached: true,
          key,
        };
      }
      logger.debug(`Cache MISS: ${key}`);
      return { data: null, cached: false, key };
    } catch (error) {
      logger.error(`Cache get error for key ${key}:`, error);
      return { data: null, cached: false, key };
    }
  }

  public async set<T>(
    key: string,
    data: T,
    ttl: number = this.defaultTTL
  ): Promise<boolean> {
    try {
      const serialized = JSON.stringify(data);
      await redisClient.setEx(key, ttl, serialized);
      logger.debug(`Cache SET: ${key} (TTL: ${ttl}s)`);
      return true;
    } catch (error) {
      logger.error(`Cache set error for key ${key}:`, error);
      return false;
    }
  }

  public async delete(key: string): Promise<boolean> {
    try {
      await redisClient.del(key);
      logger.debug(`Cache DELETE: ${key}`);
      return true;
    } catch (error) {
      logger.error(`Cache delete error for key ${key}:`, error);
      return false;
    }
  }

  public async deletePattern(pattern: string): Promise<number> {
    try {
      const keys = await redisClient.keys(`${this.cachePrefix}${pattern}*`);
      if (keys.length > 0) {
        const stringKeys = keys.map((k) => String(k));
        await redisClient.del(stringKeys);
        logger.debug(`Cache DELETE pattern: ${pattern}* (${stringKeys.length} keys)`);
      }
      return keys.length;
    } catch (error) {
      logger.error(`Cache delete pattern error: ${pattern}:`, error);
      return 0;
    }
  }

  public async exists(key: string): Promise<boolean> {
    try {
      return (await redisClient.exists(key)) === 1;
    } catch (error) {
      logger.error(`Cache exists error for key ${key}:`, error);
      return false;
    }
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
    swr: boolean = false
  ): Promise<CacheResult<T>> {
    const cached = await this.get<any>(key);

    if (cached.data !== null) {
      // Handle SWR payload
      if (swr && cached.data._swr) {
        const age = (Date.now() - cached.data.cachedAt) / 1000;
        
        if (age > ttl) {
          // Data is stale. Trigger background fetch, but return stale data immediately.
          logger.debug(`Cache SWR Background Triggered: ${key} (Age: ${age.toFixed(1)}s, Soft TTL: ${ttl}s)`);
          
          fetcher()
            .then(async (freshData) => {
              if (freshData) {
                // Store with hard TTL (e.g. 24 hours)
                const hardTtl = 86400; 
                await this.set(key, { _swr: true, cachedAt: Date.now(), data: freshData }, hardTtl);
              }
            })
            .catch(err => logger.error(`Cache SWR background fetch error for ${key}:`, err));
            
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
    try {
      const results = await redisClient.mGet(keys);
      return results.map((r) => (r ? (JSON.parse(r.toString()) as T) : null));
    } catch (error) {
      logger.error(`Cache multiGet error:`, error);
      return keys.map(() => null);
    }
  }

  public async multiSet<T>(entries: { key: string; data: T; ttl: number }[]): Promise<boolean> {
    if (entries.length === 0) return true;
    try {
      const multi = redisClient.multi();
      for (const entry of entries) {
        multi.setEx(entry.key, entry.ttl, JSON.stringify(entry.data));
      }
      await multi.exec();
      return true;
    } catch (error) {
      logger.error(`Cache multiSet error:`, error);
      return false;
    }
  }

  public async invalidateUser(userId: string): Promise<void> {
    await Promise.all([
      this.deletePattern(`user:${userId}`),
      this.deletePattern(`vaults:${userId}`),
      this.deletePattern(`leaderboard:*`),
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
    await Promise.all([
      this.deletePattern(`vault:${vaultPda}`),
      this.deletePattern(`leaderboard:*`),
    ]);
  }

  public async invalidateAll(): Promise<number> {
    return this.deletePattern("*");
  }

  // ── Trader Search Tracking (Top 10)

  public async incrementTraderSearch(displayName: string): Promise<void> {
    const key = "search:traders";
    try {
      // Increment score for this trader
      await redisClient.zIncrBy(key, 1, displayName);
      // Keep only top 10 most searched
      // Note: Redis Sorted Sets are ordered by score (ascending). 
      // ZREMRANGEBYRANK removes elements by rank. 
      // To keep TOP 10, we want to remove from the bottom.
      // If we have 11 items, items 0 to (total-11) should be removed.
      // But we can just use a negative range: ZREMRANGEBYRANK key 0 -11
      await redisClient.zRemRangeByRank(key, 0, -11);
      logger.debug(`Incremented search count for trader: ${displayName}`);
    } catch (error) {
      logger.error("Error incrementing trader search count:", error);
    }
  }

  public async getTopSearchedTraders(): Promise<string[]> {
    const key = "search:traders";
    try {
      // ZRANGE with REV returns highest scores first
      const traders = await redisClient.zRange(key, 0, 9, { REV: true });
      return traders.map(t => String(t));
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
  LEADERBOARD: 300,
  MARKET_STATS: 60,
  SOL_PRICE: 30,
  TRENDING_TOKENS: 300,
  USER_PROFILE: 120,
  USER_VAULTS: 60,
  VAULT: 60,
  MASTER_AUM: 120, // 2 minutes
  TOP_TRADES: 30,
  FIRST_CALLERS: 30,
  RECENT_TRADES: 60,
  VAULT_ACTIVITIES: 30,
  SOCIAL_FEED: 60,
} as const;