// zephyr-backend/src/services/ChartService.ts

import { prisma, CandleInterval } from "@zephyr/db";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "ChartService" });

export interface ChartParams {
  pair: string;
  interval: string;
  limit?: number;
}

class ChartService {
  /**
   * Fetch historical candles for a specific pair and timeframe.
   * Uses local database but falls back to GeckoTerminal for full market history.
   */
  async getCandles(params: ChartParams) {
    const { pair, interval, limit = 500 } = params;

    log.debug("Fetching candles", { pair, interval, limit });

    // 1. Try to validate interval - only query DB for valid intervals
    const validIntervals = ["M1", "M5", "M15", "H1", "D1"];
    const intervalStr = String(interval);
    const isValidEnum = validIntervals.includes(intervalStr);

    // Only query DB if interval is valid enum, otherwise skip to market data
    let localCandles: any[] = [];
    if (isValidEnum) {
      localCandles = await prisma.candle.findMany({
        where: {
          pair,
          interval: intervalStr as CandleInterval,
        },
        orderBy: {
          timestamp: "desc",
        },
        take: limit,
        select: {
          timestamp: true,
          open: true,
          high: true,
          low: true,
          close: true,
          volume: true,
        },
      });

      // 2. If we have enough local data, return it
      if (localCandles.length >= 100) {
        return localCandles.reverse().map((c) => ({
          time: Math.floor(c.timestamp.getTime() / 1000),
          open: parseFloat(c.open.toString()),
          high: parseFloat(c.high.toString()),
          low: parseFloat(c.low.toString()),
          close: parseFloat(c.close.toString()),
          volume: parseFloat(c.volume.toString()),
        }));
      }
    }

    // 3. Fallback: Proxy market data from GeckoTerminal for custom intervals (H4, etc.)
    try {
      log.info("No local data or custom interval, fetching from market proxy", {
        pair,
        interval: intervalStr,
      });
      const marketCandles = await this.fetchMarketData(pair, intervalStr, limit);

      if (marketCandles.length > 0) {
        return marketCandles;
      }
    } catch (err) {
      log.error("Failed to fetch market proxy data", { pair, err: (err as Error).message });
    }

    // 4. Return whatever local data we have as absolute fallback
    if (localCandles.length > 0) {
      return localCandles.reverse().map((c) => ({
        time: Math.floor(c.timestamp.getTime() / 1000),
        open: parseFloat(c.open.toString()),
        high: parseFloat(c.high.toString()),
        low: parseFloat(c.low.toString()),
        close: parseFloat(c.close.toString()),
        volume: parseFloat(c.volume.toString()),
      }));
    }

    return [];
  }

  /**
   * Fetch historical candles from GeckoTerminal API.
   * Requires resolving the pool address first.
   */
  private async fetchMarketData(pair: string, interval: string, limit: number) {
    // 1. Parse pair (e.g. "INKCOIN/SOL" -> base: INKCOIN, quote: SOL)
    const parts = pair.split("/");
    const baseSymbol = parts[0].trim().toUpperCase();
    const quoteSymbol = parts[1]?.trim().toUpperCase() || "USDC";

    log.info("Fetching market data", { pair, baseSymbol, quoteSymbol });

    // 2. Get pool address from DexScreener
    const dexRes = await fetch(`https://api.dexscreener.com/latest/dex/search?q=${baseSymbol}`);
    if (!dexRes.ok) {
      log.error("DexScreener search failed", { status: dexRes.status });
      return [];
    }
    const dexData = (await dexRes.json()) as any;

    // Filter for Solana pools only - match both base and quote
    const solanaPools = (dexData.pairs || []).filter(
      (p: any) =>
        p.chainId === "solana" &&
        p.baseToken?.symbol?.toUpperCase() === baseSymbol &&
        p.quoteToken?.symbol?.toUpperCase() === quoteSymbol,
    );

    if (solanaPools.length === 0) {
      log.warn("No matching pool found", {
        baseSymbol,
        quoteSymbol,
        available: dexData.pairs?.length,
      });
      return [];
    }

    const poolAddress = solanaPools[0].pairAddress;
    log.info("Found pool", { poolAddress, baseSymbol, quoteSymbol });

    // 3. Map interval to GeckoTerminal format
    const gtIntervalMap: Record<string, string> = {
      M1: "minute",
      M5: "minute",
      M15: "minute",
      H1: "hour",
      H4: "hour",
      D1: "day",
    };

    const gtAggregateMap: Record<string, string> = {
      M1: "1",
      M5: "5",
      M15: "15",
      H1: "1",
      H4: "4",
      D1: "1",
    };

    const type = gtIntervalMap[interval] || "minute";
    const aggregate = gtAggregateMap[interval] || "15";

    // 4. Fetch OHLCV from GeckoTerminal
    try {
      const gtUrl = `https://api.geckoterminal.com/api/v2/networks/solana/pools/${poolAddress}/ohlcv/${type}?aggregate=${aggregate}&limit=${limit}`;
      log.info("Fetching from GeckoTerminal", { gtUrl, type, aggregate });
      const gtRes = await fetch(gtUrl);
      if (!gtRes.ok) {
        log.error("GeckoTerminal request failed", { status: gtRes.status, poolAddress });
        return [];
      }

      const gtData = (await gtRes.json()) as any;
      const ohlcvList = gtData.data?.attributes?.ohlcv_list || [];

      // GeckoTerminal returns: [timestamp, open, high, low, close, volume]
      return ohlcvList
        .map((c: number[]) => ({
          time: c[0],
          open: c[1],
          high: c[2],
          low: c[3],
          close: c[4],
          volume: c[5],
        }))
        .sort((a: { time: number }, b: { time: number }) => a.time - b.time);
    } catch (err) {
      log.error("GeckoTerminal fetch error", { error: (err as Error).message, poolAddress });
      return [];
    }
  }
}

export const chartService = new ChartService();
