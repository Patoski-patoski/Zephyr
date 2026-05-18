import { prisma, CandleInterval } from "@zephyr/db";
import { logger } from "@zephyr/core";
import { Decimal } from "@prisma/client/runtime/client";
import { ohlcService } from "./OHLCService";

const log = logger.child({ module: "PricePollerService" });

const PYTH_HERMES_API = "https://hermes.pyth.network";
const PRICE_FEEDS_SEARCH = `${PYTH_HERMES_API}/v2/price_feeds`;
const PRICE_UPDATES_LATEST = `${PYTH_HERMES_API}/v2/updates/price/latest`;

const POLL_INTERVAL_MS = 60_000; // Poll every minute

const DEFAULT_TOKEN_LIST = [
  { symbol: "SOL", quote: "USDC" },
  { symbol: "BONK", quote: "USDC" },
  { symbol: "WIF", quote: "USDC" },
  { symbol: "JUP", quote: "USDC" },
  { symbol: "PEPE", quote: "USDC" },
  { symbol: "POPCAT", quote: "USDC" },
  { symbol: "GOAT", quote: "USDC" },
  { symbol: "MOG", quote: "USDC" },
  { symbol: "AI16Z", quote: "USDC" },
  { symbol: "FWIF", quote: "USDC" },
];

interface PythPriceResponse {
  id: string;
  price?: {
    price: string;
    conf: string;
    expo: number;
    publish_time: number;
  };
}

interface TokenSearchResult {
  id: string;
  attributes: {
    base: string;
    quote_currency: string;
  };
}

class PricePollerService {
  private tokenIdCache: Map<string, string> = new Map();
  private isRunning: boolean = false;
  private intervalId: NodeJS.Timeout | null = null;

  // L1 Cache for prices to handle API downtime
  private priceCache: Map<string, { price: number; timestamp: number }> = new Map();
  private cacheTTL = 300000; // 5 minutes

  // Circuit breaker for external APIs
  private isApiDown = false;
  private lastApiError = 0;
  private apiRetryInterval = 60000; // 60s

  private checkApiHealth(): boolean {
    if (this.isApiDown) {
      if (Date.now() - this.lastApiError > this.apiRetryInterval) {
        this.isApiDown = false;
        log.info("PricePollerService: Attempting to resume API operations...");
        return true;
      }
      return false;
    }
    return true;
  }

  private handleApiError(err: any) {
    if (!this.isApiDown) {
      log.warn("PricePollerService: External API issue detected. Entering circuit-breaker mode.", { 
        error: err?.message || String(err) 
      });
    }
    this.isApiDown = true;
    this.lastApiError = Date.now();
  }

  /**
   * Start the price poller.
   * Fetches prices from Pyth and writes to OHLC candles.
   */
  start(): void {
    if (this.isRunning) {
      log.warn("Price poller already running");
      return;
    }

    this.isRunning = true;
    log.info("Starting price poller", { intervalMs: POLL_INTERVAL_MS });

    // Initial fetch
    this.pollAllTokens();

    // Schedule recurring polls
    this.intervalId = setInterval(() => {
      this.pollAllTokens();
    }, POLL_INTERVAL_MS);
  }

  /**
   * Stop the price poller.
   */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    log.info("Price poller stopped");
  }

  /**
   * Poll all configured tokens.
   */
  private async pollAllTokens(): Promise<void> {
    log.debug("Polling all tokens...");

    for (const token of DEFAULT_TOKEN_LIST) {
      try {
        await this.pollToken(token.symbol, token.quote);
      } catch (err) {
        log.error("Failed to poll token", { symbol: token.symbol, err: (err as Error).message });
      }
    }

    log.debug("Poll cycle complete");
  }

  /**
   * Poll a single token's price.
   */
  private async pollToken(symbol: string, quote: string): Promise<void> {
    const pair = `${symbol}/${quote}`;

    // 1. Check health first
    if (!this.checkApiHealth()) {
      // Serve from cache if available
      const cached = this.priceCache.get(symbol);
      if (cached && Date.now() - cached.timestamp < this.cacheTTL) {
        log.debug("Serving price from L1 cache during API downtime", { symbol });
        await this.recordPrice(pair, cached.price, new Date(cached.timestamp));
      }
      return;
    }

    // 1. Get Pyth ID for this token
    const pythId = await this.getPythId(symbol);
    if (!pythId) {
      log.debug("No Pyth ID found for token", { symbol });
      return;
    }

    // 2. Fetch price from Pyth
    const priceData = await this.fetchPythPrice(pythId);
    if (!priceData) {
      log.debug("No price from Pyth", { symbol, pythId });
      // Fallback to cache
      const cached = this.priceCache.get(symbol);
      if (cached) {
        await this.recordPrice(pair, cached.price, new Date(cached.timestamp));
      }
      return;
    }

    // 3. Update L1 cache
    this.priceCache.set(symbol, priceData);

    // 4. Record to OHLC service
    await this.recordPrice(pair, priceData.price, new Date(priceData.timestamp * 1000));
  }

  /**
   * Record price to OHLC service.
   */
  private async recordPrice(pair: string, priceNum: number, timestamp: Date): Promise<void> {
    const price = new Decimal(priceNum);
    const volume = new Decimal(0);

    await ohlcService.recordTrade({
      pair,
      price,
      volumeUsd: volume,
      timestamp,
    });

    log.debug("Recorded candle", { pair, price: price.toString(), timestamp });
  }

  /**
   * Get Pyth price feed ID for a symbol (with caching).
   */
  private async getPythId(symbol: string): Promise<string | null> {
    const upperSymbol = symbol.toUpperCase();

    if (this.tokenIdCache.has(upperSymbol)) {
      return this.tokenIdCache.get(upperSymbol) || null;
    }

    try {
      const res = await fetch(
        `${PRICE_FEEDS_SEARCH}?query=${encodeURIComponent(upperSymbol)}&asset_type=crypto`
      );

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json() as TokenSearchResult[];

      const match = data.find(
        (t) => t.attributes.base?.toUpperCase() === upperSymbol
      );

      if (match) {
        this.tokenIdCache.set(upperSymbol, match.id);
        log.debug("Found Pyth ID", { symbol: upperSymbol, id: match.id });
        return match.id;
      }

      return null;
    } catch (err) {
      this.handleApiError(err);
      log.error("Failed to search Pyth ID", { err: (err as Error).message, symbol });
      return null;
    }
  }

  /**
   * Fetch price from Pyth for a given ID.
   */
  private async fetchPythPrice(
    pythId: string
  ): Promise<{ price: number; timestamp: number } | null> {
    try {
      const res = await fetch(
        `${PRICE_UPDATES_LATEST}?ids%5B%5D=${pythId}&encoding=hex`
      );

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json() as { parsed?: Array<{ price?: { price: string; expo: number; publish_time: number } }> };
      const parsed = data.parsed?.[0];

      if (!parsed?.price?.price) return null;

      const price =
        Number(parsed.price.price) * Math.pow(10, parsed.price.expo);
      const timestamp = parsed.price.publish_time;

      return { price, timestamp };
    } catch (err) {
      this.handleApiError(err);
      log.error("Failed to fetch Pyth price", {
        err: (err as Error).message,
        pythId,
      });
      return null;
    }
  }

  /**
   * Manually trigger a poll (for testing).
   */
  async triggerPoll(): Promise<void> {
    await this.pollAllTokens();
  }
}

export const pricePollerService = new PricePollerService();