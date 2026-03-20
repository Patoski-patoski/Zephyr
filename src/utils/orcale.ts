// backend/src/utils/oracle.ts
//
// Pyth Network price fetching via the Hermes REST API.
// No SDK dependency — uses native fetch (available in Node 18+).
//
// UNIT CONVENTION (must match trigger_profit_take.rs):
// All prices returned are in micro-USD: 1_000_000 = $1.00
// This is identical to what the smart contract expects as `oracle_price`.

import logger from "../config/logger";

const log = logger.child({ module: "OracleUtils" });

// pyth hermes REST API (public, no API key required for devnet)
const HERMES_BASE_URL = "https://hermes.pyth.network";

// Stateless threshold: reject prices older than 60 seconds
const MAX_STATELESS_PRICE_SECONDS = 60;

// Confidence interval cap: reject prices where confidence > 1% of price
// e.g. price = $100, confidence must be <$1.00
const MAX_CONFIDENCE_RATIO_BPS = 100; // 100 basis points = 1% in basis point

// --- Hermes / Pyth API response interfaces ---
export interface HermesBinary {
  data: string[];
  encoding: string;
}

export interface HermesPriceObject {
  conf: string;
  expo: number;
  price: string;
  publish_time: number;
}

export interface HermesMetadata {
  prev_publish_time: number;
  proof_available_time: number;
  slot: number;
}

export interface HermesParsedItem {
  ema_price?: HermesPriceObject;
  id: string;
  metadata?: HermesMetadata;
  price: HermesPriceObject;
}

export interface HermesApiResponse {
  binary?: HermesBinary;
  parsed?: HermesParsedItem[];
}

export interface OraclePrice {
  /** Price in micro-USD (1_000_000 = $1.00) - matches on-chain unit */
  microUsd: bigint;
  /** Confidence interval in micro-USD */
  confidenceMicroUsd: bigint;
  /** Unix timestamp of the price */
  publishTime: number;
  /** The pyth price feed ID used */
  feedId: string;
}

/**
 * Fetch the latest price for a pyth price feed ID.
 *
 * @param feedId Hex Price feed Id (with or without 0x prefix)
 *               e.g. "0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43"
 *               is BTC/USD on devnet
 *
 * @returns OraclePrice with price in micro-USD, or throws if stale/invalid
 *
 * Common devnet feed IDs:
 *   SOL/USD: 0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d
 *   BTC/USD: 0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43
 *   ETH/USD: 0xff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace
 */
export async function fetchPythPrice(feedId: string): Promise<OraclePrice> {
  const normalizedId = feedId.startsWith("0x") ? feedId.slice(2) : feedId;
  const url = `${HERMES_BASE_URL}/v2/updates/price/latest?ids[]=${normalizedId}`;

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5000), // 5 second timeout
  });

  if (!response.ok) {
    throw new Error(`Hermes API error: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as HermesApiResponse;
  const parsed = data?.parsed?.[0] as HermesParsedItem | undefined;

  if (!parsed) {
    throw new Error(`No price data returned for feed ${feedId}`);
  }

  const { price: priceData } = parsed;
  const publishTime: number = priceData.publish_time;

  // --- Staleness check ---
  const ageSeconds = Math.floor(Date.now() / 1000) - publishTime;
  if (ageSeconds > MAX_STATELESS_PRICE_SECONDS) {
    throw new Error(
      `Oracle price is stale: ${ageSeconds}s old (max ${MAX_STATELESS_PRICE_SECONDS}s)`,
    );
  }

  // Pyth returns: price (i64 string), conf (u64 string), expo (i32)
  // Real price = price * 10^expo
  const rawPrice: bigint = BigInt(priceData.price);
  const rawConf: bigint = BigInt(priceData.conf);
  const expo: number = priceData.expo; // typically negative, e.g. -8 for 8 decimals

  // ----- Confidence interval check -----
  // cond_ratio_bps = conf * 10_000 / |price|
  const absPrice = rawPrice < 0n ? -rawPrice : rawPrice;
  if (absPrice === 0n) {
    throw new Error(`Oracle price is zero`);
  }
  const confRatioBps = (rawConf * 10_000n) / absPrice;
  if (confRatioBps > BigInt(MAX_CONFIDENCE_RATIO_BPS)) {
    throw new Error(
      `Oracle confidence too wide: ${confRatioBps}bps (max ${MAX_CONFIDENCE_RATIO_BPS}bps)`,
    );
  }

  // ---- Convert to micro-USD ----
  // micro-USD = price * 10^(expo + 6)
  // e.g. BTC price = 6_700_000_000 with expo -8
  //   → 6_700_000_000 * 10^(-8 + 6) = 6_700_000_000 * 10^(-2) = 67_000_000 micro-USD ($67)
  const microUsd = hermesToMicroUsd(rawPrice, expo);
  const confidenceMicroUsd = hermesToMicroUsd(rawConf, expo);

  log.debug("Oracle price fetched", {
    feedId,
    rawPrice: rawPrice.toString(),
    expo,
    microUsd: microUsd.toString(),
    ageSeconds,
  });

  return {
    microUsd,
    confidenceMicroUsd,
    publishTime,
    feedId: normalizedId,
  };
}

/**
 * Batch fetch prices for multiple feed IDs in a single HTTP request.
 * More efficient than calling fetchPythPrice() in a loop.
 *
 * @returns Map of feedId (no 0x prefix) to OraclePrice
 */
export async function fetchPythPriceBatch(feedIds: string[]): Promise<Map<string, OraclePrice>> {
  if (feedIds.length === 0) return new Map();

  const normalized = feedIds.map((id) => (id.startsWith("0x") ? id.slice(2) : id));
  const params = normalized.map((id) => `ids[]=${id}`).join("&");
  const url = `${HERMES_BASE_URL}/v2/updates/price/latest?${params}`;

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Hermes batch API error: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as HermesApiResponse;
  const result = new Map<string, OraclePrice>();

  for (const parsed of data?.parsed ?? []) {
    try {
      const feedId: string = parsed.id;
      const priceData = parsed.price;
      const publishTime: number = priceData.publish_time;

      const ageSeconds = Math.floor(Date.now() / 1000) - publishTime;
      if (ageSeconds > MAX_STATELESS_PRICE_SECONDS) {
        log.warn("Skipping stale price in batch", { feedId, ageSeconds });
        continue;
      }

      const rawPrice: bigint = BigInt(priceData.price);
      const rawConf: bigint = BigInt(priceData.conf);
      const expo: number = priceData.expo;

      const absPrice = rawPrice < 0n ? -rawPrice : rawPrice;
      if (absPrice === 0n) continue;

      const confRatioBps = (rawConf * 10_000n) / absPrice;
      if (confRatioBps > BigInt(MAX_CONFIDENCE_RATIO_BPS)) {
        log.warn("Skipping wide-confidence price in batch", {
          feedId,
          confRatioBps: confRatioBps.toString(),
        });
        continue;
      }

      result.set(feedId, {
        microUsd: hermesToMicroUsd(rawPrice, expo),
        confidenceMicroUsd: hermesToMicroUsd(rawConf, expo),
        publishTime,
        feedId,
      });
    } catch (error) {
      log.warn("Failed to parse one price in batch", { error });
    }
  }

  return result;
}

/**
 * Convert a raw Pyth price + exponent to micro-USD.
 *
 * Formula: microUsd = price * 10^(expo + 6)
 *
 * This must match the logic in trigger_profit_take.rs and
 * in the oracle module of any future on-chain CPI implementation.
 *
 * @param rawPrice Raw price from Pyth (can be negative for inverse feeds)
 * @param expo Exponent from Pyth (typically negative, e.g. -8 for USD pairs)
 * @returns Price in micro-USD as bigint (unsigned, prices are non-negative )
 */
export function hermesToMicroUsd(rawPrice: bigint, expo: number): bigint {
  const effectiveExpo = expo + 6; // convert to micro-USD

  if (effectiveExpo >= 0) {
    // Multiply: price * 10^effectiveExpo
    return rawPrice * 10n ** BigInt(effectiveExpo);
  } else {
    // Divide: price / 10^|-effectiveExpo|
    const divisor = 10n ** BigInt(-effectiveExpo);
    return rawPrice / divisor;
  }
}

/**
 * Convert micro-USD price back to human-readable dollar string (for logging).
 * e.g. 67_000_000n → "$67.00"
 */
export function microUsdToDisplay(microUsd: bigint): string {
  const dollars = microUsd / 1_000_000n;
  const cents = microUsd % 1_000_000n;
  return `$${dollars}.${cents.toString().padStart(6, "0").slice(0, 2)}`; // show 2 decimal places
}
