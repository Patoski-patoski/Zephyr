import { logger } from "@zephyr/core";

const log = logger.child({ module: "PythPriceService" });

const PYTH_HERMES_API = "https://hermes.pyth.network";
const PRICE_FEEDS_V2_SEARCH = `${PYTH_HERMES_API}/v2/price_feeds`;
const LATEST_PRICE_UPDATES = `${PYTH_HERMES_API}/v2/updates/price/latest`;

// interface PythPriceFeed {
//   id: string;
//   price?: {
//     price: string;
//     conf: string;
//     expo: number;
//     publish_time: number;
//   };
// }

interface PythSearchResult {
  id: string;
  attributes: {
    asset_type: string;
    base: string;
    quote_currency: string;
  };
}

export interface TokenPrice {
  price: number;
  timestamp: number;
}

class PythPriceService {
  private cache: Map<string, { price: number; timestamp: number; expiry: number }> = new Map();
  private searchCache: Map<string, string> = new Map(); // symbol -> pyth ID
  private readonly CACHE_TTL_MS = 5000;

  /**
   * Search for a token's Pyth ID by symbol.
   */
  async searchTokenId(symbol: string): Promise<string | null> {
    const upperSymbol = symbol.toUpperCase();

    if (this.searchCache.has(upperSymbol)) {
      return this.searchCache.get(upperSymbol) || null;
    }

    try {
      const res = await fetch(
        `${PRICE_FEEDS_V2_SEARCH}?query=${encodeURIComponent(upperSymbol)}&asset_type=crypto`,
      );

      if (!res.ok) return null;

      const data = (await res.json()) as PythSearchResult[];

      // Find exact match or closest
      const match = data.find(
        (s) =>
          s.attributes.base?.toUpperCase() === upperSymbol ||
          s.attributes.base?.toUpperCase().includes(upperSymbol),
      );

      if (match) {
        this.searchCache.set(upperSymbol, match.id);
        log.debug("Found Pyth ID", { symbol: upperSymbol, id: match.id });
        return match.id;
      }

      return null;
    } catch (err) {
      log.error("Failed to search token ID", { err: (err as Error).message, symbol });
      return null;
    }
  }

  /**
   * Get current SOL price from Pyth Hermes API.
   */
  async getSolPrice(): Promise<TokenPrice | null> {
    try {
      // SOL/USD feed ID
      const SOL_HEX = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
      return this.getTokenPrice(SOL_HEX);
    } catch {
      return null;
    }
  }

  /**
   * Get token price by Pyth ID (hex).
   */
  async getTokenPrice(hexId: string): Promise<TokenPrice | null> {
    try {
      const normalizedId = hexId.startsWith("0x") ? hexId.slice(2) : hexId;
      const cached = this.cache.get(normalizedId);
      if (cached && Date.now() < cached.expiry) {
        return { price: cached.price, timestamp: cached.timestamp };
      }

      const res = await fetch(`${LATEST_PRICE_UPDATES}?ids%5B%5D=${normalizedId}&encoding=hex`);

      if (!res.ok) {
        return null;
      }

      const data = (await res.json()) as {
        parsed?: Array<{
          price?: { price: string; conf: string; expo: number; publish_time: number };
        }>;
      };
      const parsed = data.parsed?.[0];

      if (!parsed?.price?.price) {
        return null;
      }

      const price = Number(parsed.price.price) * Math.pow(10, parsed.price.expo);
      const timestamp = parsed.price.publish_time;

      this.cache.set(normalizedId, { price, timestamp, expiry: Date.now() + this.CACHE_TTL_MS });

      log.debug("Got price from Pyth", { hexId, price, timestamp });
      return { price, timestamp };
    } catch (err) {
      log.error("Failed to fetch token price from Pyth", { err: (err as Error).message, hexId });
      return null;
    }
  }

  /**
   * Get price by symbol (auto-searches ID).
   */
  async getPriceBySymbol(symbol: string): Promise<TokenPrice | null> {
    const pythId = await this.searchTokenId(symbol);
    if (!pythId) return null;
    return this.getTokenPrice(pythId);
  }
}

export const pythPriceService = new PythPriceService();
