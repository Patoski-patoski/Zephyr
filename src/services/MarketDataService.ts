import { redisClient } from "../config/redis";
import { logger } from "@zephyr/core";

const COINGECKO_API = "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true";
const TRENDING_CACHE_KEY = "market:trending_tokens";
const PRICE_CACHE_KEY = "market:sol_price";
const CACHE_TTL = 3600; // 1 hour

interface CoinGeckoSolResponse {
  solana: {
    usd: number;
    usd_24h_change: number;
    usd_24h_vol: number;
  };
}

interface GeckoResponse {
  data: Array<{
    attributes: {
      name: string;
      base_token_price_usd: string;
      price_change_percentage: {
        h24?: string;
      };
      volume_usd: {
        h24?: string;
      };
    };
  }>;
}

export interface SolPriceData {
  price: number;
  change24h: number;
  volume24h: number;
}

export interface TrendingToken {
  symbol: string;
  name: string;
  priceUsd: string;
  change24h: number;
  volume24h: string;
}

class MarketDataService {
  private isRunning = false;
  private trendingInterval: NodeJS.Timeout | null = null;
  private priceInterval: NodeJS.Timeout | null = null;

  public async startBackgroundRefresh() {
    if (this.isRunning) return;
    this.isRunning = true;

    logger.info("📈 MarketDataService starting background refresh");

    // Initial fetches
    await this.refreshSolPrice();
    await this.refreshTrendingData();

    // SOL Price every 60 seconds
    this.priceInterval = setInterval(() => {
      this.refreshSolPrice();
    }, 60 * 1000);

    // Trending every 30 mins
    this.trendingInterval = setInterval(() => {
      this.refreshTrendingData();
    }, 30 * 60 * 1000);
  }

  public async refreshSolPrice() {
    try {
      const response = await fetch(COINGECKO_API);
      if (!response.ok) throw new Error(`CoinGecko API error: ${response.status}`);
      
      const data = (await response.json()) as CoinGeckoSolResponse;
      const solData = data.solana;
      
      const priceData: SolPriceData = {
        price: solData.usd,
        change24h: solData.usd_24h_change,
        volume24h: solData.usd_24h_vol,
      };

      await redisClient.set(PRICE_CACHE_KEY, JSON.stringify(priceData), {
        EX: 120, // 2 min TTL
      });
      
      logger.debug(`✅ Cached SOL Price: $${priceData.price.toFixed(2)}, 24h change: ${priceData.change24h.toFixed(2)}%`);
    } catch (err: any) {
      logger.error("Failed to refresh SOL price", { message: err.message });
    }
  }

  public async refreshTrendingData() {
    try {
      const GECKOTERMINAL_API = "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?duration=24h";
      const response = await fetch(GECKOTERMINAL_API, {
        headers: {
          "Accept": "application/json",
          "User-Agent": "ZephyrAlpha/1.0",
        },
      });

      if (!response.ok) throw new Error(`GeckoTerminal error: ${response.status}`);
      
      const json = (await response.json()) as GeckoResponse;
      const rawData = json.data;

      if (!Array.isArray(rawData)) throw new Error("Invalid response format from Gecko");

      const processed: TrendingToken[] = rawData.slice(0, 10).map((item) => {
        const attr = item.attributes;
        const nameParts = attr.name.split(" / ");
        return {
          symbol: `$${nameParts[0]}`,
          name: attr.name,
          priceUsd: attr.base_token_price_usd,
          change24h: parseFloat(attr.price_change_percentage.h24 || "0"),
          volume24h: attr.volume_usd.h24 || "0",
        };
      });

      await redisClient.set(TRENDING_CACHE_KEY, JSON.stringify(processed), {
        EX: CACHE_TTL,
      });

      logger.info(`✅ Cached ${processed.length} trending tokens in Redis`);
    } catch (err: any) {
      logger.error("Failed to refresh trending market data", { message: err.message });
    }
  }

  private parseRedisValue<T>(value: string | Buffer | null, fallback: T): T {
    if (!value) return fallback;
    const str = Buffer.isBuffer(value) ? value.toString("utf-8") : value;
    try {
      return JSON.parse(str) as T;
    } catch {
      return fallback;
    }
  }

  public async getSolPrice(): Promise<SolPriceData> {
    const cached = this.parseRedisValue<SolPriceData | null>(await redisClient.get(PRICE_CACHE_KEY), null);
    if (cached) return cached;
    
    await this.refreshSolPrice();
    return this.parseRedisValue<SolPriceData>(await redisClient.get(PRICE_CACHE_KEY), {
      price: 79, // Fallback price
      change24h: 0,
      volume24h: 0,
    });
  }

  public async getTrendingTokens(): Promise<TrendingToken[]> {
    const cached = this.parseRedisValue<TrendingToken[] | null>(await redisClient.get(TRENDING_CACHE_KEY), null);
    if (cached) return cached;
    
    await this.refreshTrendingData();
    return this.parseRedisValue<TrendingToken[]>(await redisClient.get(TRENDING_CACHE_KEY), []);
  }
}

export const marketDataService = new MarketDataService();
