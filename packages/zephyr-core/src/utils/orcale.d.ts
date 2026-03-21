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
export declare function fetchPythPrice(feedId: string): Promise<OraclePrice>;
/**
 * Batch fetch prices for multiple feed IDs in a single HTTP request.
 * More efficient than calling fetchPythPrice() in a loop.
 *
 * @returns Map of feedId (no 0x prefix) to OraclePrice
 */
export declare function fetchPythPriceBatch(feedIds: string[]): Promise<Map<string, OraclePrice>>;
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
export declare function hermesToMicroUsd(rawPrice: bigint, expo: number): bigint;
/**
 * Convert micro-USD price back to human-readable dollar string (for logging).
 * e.g. 67_000_000n → "$67.00"
 */
export declare function microUsdToDisplay(microUsd: bigint): string;
