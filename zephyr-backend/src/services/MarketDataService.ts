import { cachingService, CACHE_TTL } from "./RedisCachingService";
import { logger } from "@zephyr/core";

const COINGECKO_API =
  "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true";
const TRENDING_CACHE_KEY = "market:trending_tokens";
const PRICE_CACHE_KEY = "market:sol_price";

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
    this.trendingInterval = setInterval(
      () => {
        this.refreshTrendingData();
      },
      30 * 60 * 1000,
    );
  }

  public async refreshSolPrice(): Promise<SolPriceData | null> {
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

      await cachingService.set(PRICE_CACHE_KEY, priceData, CACHE_TTL.SOL_PRICE);

      logger.debug(
        `✅ Cached SOL Price: $${priceData.price.toFixed(2)}, 24h change: ${priceData.change24h.toFixed(2)}%`,
      );
      return priceData;
    } catch (err: any) {
      logger.error("Failed to refresh SOL price", { message: err.message });
      return null;
    }
  }

  public async refreshTrendingData(): Promise<TrendingToken[]> {
    try {
      const GECKOTERMINAL_API =
        "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?duration=24h";
      const response = await fetch(GECKOTERMINAL_API, {
        headers: {
          Accept: "application/json",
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

      await cachingService.set(TRENDING_CACHE_KEY, processed, CACHE_TTL.TRENDING_TOKENS);

      logger.info(`✅ Cached ${processed.length} trending tokens in Redis`);
      return processed;
    } catch (err: any) {
      logger.error("Failed to refresh trending market data", { message: err.message });
      return [];
    }
  }

  public async getSolPrice(): Promise<SolPriceData> {
    const result = await cachingService.get<SolPriceData>(PRICE_CACHE_KEY);
    if (result.data) return result.data;

    const fresh = await this.refreshSolPrice();
    return (
      fresh || {
        price: 145, // Updated fallback price to be more realistic
        change24h: 0,
        volume24h: 0,
      }
    );
  }

  public async getTrendingTokens(): Promise<TrendingToken[]> {
    const result = await cachingService.get<TrendingToken[]>(TRENDING_CACHE_KEY);
    if (result.data) return result.data;

    return await this.refreshTrendingData();
  }
}

export const marketDataService = new MarketDataService();
