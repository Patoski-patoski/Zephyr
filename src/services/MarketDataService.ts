import { redisClient } from "../config/redis";
import { logger } from "@zephyr/core";

const GECKOTERMINAL_API = "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?duration=24h";
const PYTH_HERMES_API = "https://hermes.pyth.network/v2/updates/price/latest?ids[]=ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

const TRENDING_CACHE_KEY = "market:trending_tokens";
const PRICE_CACHE_KEY = "market:sol_price";
const CACHE_TTL = 3600; // 1 hour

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
    await this.refreshTrendingData();
    await this.refreshSolPrice();

    // Trending every 30 mins
    this.trendingInterval = setInterval(() => {
      this.refreshTrendingData();
    }, 30 * 60 * 1000);

    // SOL Price every 20 seconds (standard for trading apps)
    this.priceInterval = setInterval(() => {
      this.refreshSolPrice();
    }, 20 * 1000);
  }

  public async refreshSolPrice() {
    try {
      const response = await fetch(PYTH_HERMES_API);
      if (!response.ok) throw new Error(`Pyth API error: ${response.status}`);
      
      const data = await response.json();
      const priceData = data.parsed[0].price;
      const price = parseFloat(priceData.price) * Math.pow(10, priceData.expo);

      await redisClient.set(PRICE_CACHE_KEY, price.toString(), {
        EX: 60, // Short TTL for price
      });
      
      logger.debug(`✅ Cached SOL Price: $${price.toFixed(2)}`);
    } catch (err: any) {
      logger.error("Failed to refresh SOL price", { message: err.message });
    }
  }

  public async refreshTrendingData() {
    try {
      const response = await fetch(GECKOTERMINAL_API, {
        headers: {
          "Accept": "application/json",
          "User-Agent": "ZephyrAlpha/1.0",
        },
      });

      if (!response.ok) throw new Error(`GeckoTerminal error: ${response.status}`);
      
      const json = await response.json();
      const rawData = json.data;

      if (!Array.isArray(rawData)) throw new Error("Invalid response format from Gecko");

      const processed: TrendingToken[] = rawData.slice(0, 10).map((item: any) => {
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

  public async getSolPrice(): Promise<number> {
    const cached = await redisClient.get(PRICE_CACHE_KEY);
    if (cached) return parseFloat(cached);
    
    await this.refreshSolPrice();
    const fresh = await redisClient.get(PRICE_CACHE_KEY);
    return fresh ? parseFloat(fresh) : 150; // Fallback
  }

  public async getTrendingTokens(): Promise<TrendingToken[]> {
    const cached = await redisClient.get(TRENDING_CACHE_KEY);
    if (cached) return JSON.parse(cached);
    
    await this.refreshTrendingData();
    const fresh = await redisClient.get(TRENDING_CACHE_KEY);
    return fresh ? JSON.parse(fresh) : [];
  }
}

export const marketDataService = new MarketDataService();
