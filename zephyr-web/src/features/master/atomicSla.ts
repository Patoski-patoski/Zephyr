// zephyr-web/src/features/master/atomicSla.ts
//
// Atomic-execution SLA whitelist (the "top-50 pair guarantee").
//
// Pairs where BOTH legs resolve to a mint on this list are candidates for the
// single-transaction atomic SLA: short, deep-liquidity routes that fit under
// Solana's 1232-byte / 1.4M-CU caps along with the atomic copier fan-out. Any
// exotic / meme mint NOT on the list (ANTFUN, ANSEM, ...) is expected to take
// the slot-based fallback path because Jupiter routes them through many
// intermediate pools.
//
// This list is a POLICY layer, not an execution switch: the on-chain program
// still enforces `atomic_threshold` + the message/CU budget. It exists so the
// frontend can (a) report which pairs are guaranteed-atomic to traders, and
// (b) warn loudly when a whitelisted "major" pair unexpectedly falls back to
// slot-based execution (a product/SLA surprise worth surfacing).
//
// ⚠️  CURATED LIST — the mints below are the widely-known mainnet addresses.
//    Before relying on the SLA for a given pair in production, validate each
//    mint on-chain (e.g. via Solana explorer) — mint addresses are NOT
//    structural pubkeys, so a typo here silently disqualifies a pair.
//
// Extending the list at runtime works via VITE_ATOMIC_SLA_TOKENS (JSON array
// of { symbol, mint }) — see getSlaTokens(). Deploy new permanent additions
// by editing TOP_TOKENS below.

export interface AtomicSlaToken {
  symbol: string;
  mint: string;
}

/**
 * Curated whitelist of top-liquidity Solana tokens.
 *
 * These are the tokens that most often enjoy single-transaction atomic
 * execution: every listed mint has a deep, direct pool (SOL/USDC/xSOL/stables
 * and the major DeFi majors), so Jupiter returns a short single-leg route that
 * fits alongside the whole copier fan-out.
 */
export const TOP_TOKENS: AtomicSlaToken[] = [
  { symbol: "SOL", mint: "So11111111111111111111111111111111111111112" }, // native / wSOL
  { symbol: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
  { symbol: "USDT", mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" },
  { symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { symbol: "RAY", mint: "4k3Dyjzvzp8e3Gk5MxyjXfHdTRPGYrWvZzs1tvX1Xxg" },
  { symbol: "PYTH", mint: "HZ1JovNiVvGrGNijY3n6MqaqW3tyRkgEAAhFxZXffgL" },
  { symbol: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { symbol: "WIF", mint: "EKpQGSJYFoeYpeKtGxY7V4PNrGWGLCoXwq8xpWFMmcg" },
  { symbol: "mSOL", mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So" },
  { symbol: "JitoSOL", mint: "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn" },
  { symbol: "bSOL", mint: "bSo13r4TkiE4KumL71LsHTPpL2euBYLPxVMhxAVX1e" },
  { symbol: "HNT", mint: "hntyVP6YFm1Hg25TN9SWzuBhfQ3h9YQ8Li6dLKpY9kWc" },
  { symbol: "W", mint: "85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAvQ" }, // Wormhole
  { symbol: "JTO", mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL" },
];

let memoizedList: AtomicSlaToken[] | null = null;
let memoizedRaw: string | undefined = undefined;

/**
 * The effective SLA token list. Defaults to TOP_TOKENS, extended with any
 * entries supplied via VITE_ATOMIC_SLA_TOKENS (a JSON array of
 * `{ "symbol": "...", "mint": "..." }`). Runtime-extendable so ops can add a
 * newly-deepened pair without a code deploy.
 */
export function getSlaTokens(): AtomicSlaToken[] {
  const raw = import.meta.env.VITE_ATOMIC_SLA_TOKENS;
  if (memoizedList && raw === memoizedRaw) return memoizedList;
  memoizedRaw = raw;

  const tokens = [...TOP_TOKENS];
  if (raw && raw.trim()) {
    try {
      const extras = JSON.parse(raw) as AtomicSlaToken[];
      if (Array.isArray(extras)) tokens.push(...extras);
    } catch {
      console.warn(
        "VITE_ATOMIC_SLA_TOKENS is not valid JSON — ignoring runtime SLA additions.",
      );
    }
  }

  // De-dupe by mint (last wins), keep order.
  const seen = new Map<string, AtomicSlaToken>();
  for (const t of tokens) seen.set(t.mint, t);
  memoizedList = Array.from(seen.values());
  return memoizedList;
}

const globalMintSet = () => new Set(getSlaTokens().map((t) => t.mint));

/**
 * True when `mint` is a token on the atomic-SLA whitelist.
 */
export function isAtomicSlaMint(mint: string): boolean {
  if (!mint) return false;
  return globalMintSet().has(mint);
}

export type AtomicSlaStatus =
  | "ATOMIC_SLA_ELIGIBLE"
  | "FALLBACK_EXPECTED";

/**
 * Classify a pair for the atomic SLA.
 *
 * - ATOMIC_SLA_ELIGIBLE: both legs are whitelisted majors → we expect/strive
 *   for single-transaction atomic execution and treat a slot-based fallback as
 *   an anomaly worth surfacing.
 * - FALLBACK_EXPECTED: at least one leg is an off-list (typically meme/exotic)
 *   token → slot-based execution is the designed path.
 */
export function getAtomicSlaStatus(
  tokenInMint: string,
  tokenOutMint: string,
): AtomicSlaStatus {
  const set = globalMintSet();
  if (set.has(tokenInMint) && set.has(tokenOutMint)) {
    return "ATOMIC_SLA_ELIGIBLE";
  }
  return "FALLBACK_EXPECTED";
}

/** Convenience boolean wrapper around getAtomicSlaStatus. */
export function isAtomicSlaPair(
  tokenInMint: string,
  tokenOutMint: string,
): boolean {
  return getAtomicSlaStatus(tokenInMint, tokenOutMint) === "ATOMIC_SLA_ELIGIBLE";
}