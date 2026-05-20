// zephyr-backend/src/services/OraclePriceService.ts

import { logger } from "@zephyr/core";
import { prisma, CandleInterval } from "@zephyr/db";
import { pythPriceService } from "./PythPriceService";

const log = logger.child({ module: "OraclePriceService" });

const JUPITER_API = "https://api.jup.ag/tokens/v2";

class OraclePriceService {
  /**
   * Fetches the latest price for a given pair.
   * Priority: 1) Pyth (dynamic search), 2) Jupiter, 3) DB, 4) CoinGecko
   */
  async getLatestPrice(pair: string): Promise<{ price: number; timestamp: number }> {
    log.debug("Fetching latest oracle price", { pair });

    const [baseToken, quoteToken] = pair.split("/");

    // 1. Try Pyth dynamic (auto-searches for any token)
    if (quoteToken?.toUpperCase() === "USDC" || quoteToken?.toUpperCase() === "USD") {
      try {
        const pythPrice = await pythPriceService.getPriceBySymbol(baseToken);
        if (pythPrice && pythPrice.price > 0) {
          log.debug("Got price from Pyth", { pair, price: pythPrice.price });
          return {
            price: pythPrice.price,
            timestamp: pythPrice.timestamp,
          };
        }
      } catch (err) {
        log.warn("Pyth fetch failed", { err: (err as Error).message });
      }
    }

    // 2. Try Jupiter (fallback)
    try {
      const res = await fetch(
        `${JUPITER_API}/search?query=${encodeURIComponent(baseToken)}&limit=1`,
      );
      const data = await res.json();
      if (data && data[0]?.usdPrice) {
        log.debug("Got price from Jupiter fallback", { pair, price: data[0].usdPrice });
        return {
          price: data[0].usdPrice,
          timestamp: Math.floor(Date.now() / 1000),
        };
      }
    } catch (err) {
      log.warn("Jupiter fallback failed", { err: (err as Error).message });
    }

    // 3. Try DB candle
    const latestCandle = await prisma.candle.findFirst({
      where: { pair, interval: CandleInterval.M1 },
      orderBy: { timestamp: "desc" },
      select: { close: true, timestamp: true },
    });

    if (latestCandle && Number(latestCandle.close) > 0) {
      log.debug("Got price from DB candle", { pair, price: latestCandle.close });
      return {
        price: Number(latestCandle.close),
        timestamp: Math.floor(latestCandle.timestamp.getTime() / 1000),
      };
    }

    // 4. CoinGecko fallback for SOL
    if (baseToken.toUpperCase() === "SOL") {
      try {
        const response = await fetch(
          "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd",
        );
        const data = (await response.json()) as { solana: { usd: number } };
        log.debug("Got price from CoinGecko fallback", { pair, price: data.solana.usd });
        return {
          price: data.solana.usd,
          timestamp: Math.floor(Date.now() / 1000),
        };
      } catch (err) {
        log.error("CoinGecko fallback failed", { err });
      }
    }

    log.warn("No price source available", { pair });
    return {
      price: 0,
      timestamp: Math.floor(Date.now() / 1000),
    };
  }
}

export const oraclePriceService = new OraclePriceService();
