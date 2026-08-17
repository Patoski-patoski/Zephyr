import { Router, Request, Response } from "express";
import { logger } from "@zephyr/core";

const router = Router();

const HELIUS_RPC_URL = process.env.SOLANA_RPC_URL;
export const HELIUS_WS_URL = process.env.SOLANA_WS_URL;

const ALLOWED_METHODS = new Set([
  "getAccountInfo",
  "getBalance",
  "getBlockHeight",
  "getLatestBlockhash",
  "getMinimumBalanceForRentExemption",
  "getMultipleAccounts",
  "getProgramAccounts",
  "getRecentPrioritizationFees",
  "getSignatureStatuses",
  "getSignaturesForAddress",
  "getTokenAccountBalance",
  "getTokenAccountsByOwner",
  "getTransaction",
  "sendTransaction",
  "simulateTransaction",
  "getEpochInfo",
  "getEpochSchedule",
  "getFeeForMessage",
  "getHealth",
  "getSlot",
  "getStakeActivation",
  "getSupply",
  "getTokenLargestAccounts",
  "getVoteAccounts",
  "isBlockhashValid",
  "requestAirdrop",
]);

// ---------------------------------------------------------------------------
// Why we still see 429s even when only one user is online:
//
//  1. This route had a blunt 120 requests/min per-IP limiter. The frontend
//     fans out a LOT of reads (getBalance/getTokenAccountsByOwner/etc.) across
//     several `new Connection()` instances + query pooling/retries, so a single
//     user can blow past 120/min and hit "Rate limit exceeded".
//  2. Those reads then arrive at Helius in bursts. The Helius *free* plan has a
//     low requests-per-second burst cap (a few req/sec), so even one user
//     tripping it returns 429 upstream — which we were passing straight through.
//
// We can't raise Helius's free burst from the server, but we CAN stop
// hammering it, which fixes the visible 429 without a paid plan:
//   - cache idempotent reads (repeated getBalance/etc. rarely reach Helius),
//   - coalesce concurrent identical requests into one upstream call,
//   - cap concurrent upstream traffic (so we never burst the free tier),
//   - and only then relax our own per-IP budget (the cache keeps Helius safe).
// ---------------------------------------------------------------------------

// TTL (ms) per idempotent read method. Methods not listed are never cached.
const READ_CACHE_TTL_MS: Record<string, number> = {
  getBalance: 1_500,
  getAccountInfo: 1_500,
  getMultipleAccounts: 1_500,
  getBlockHeight: 1_500,
  getLatestBlockhash: 4_000,
  getHealth: 1_500,
  getSlot: 1_500,
  getMinimumBalanceForRentExemption: 30_000,
  getRecentPrioritizationFees: 3_000,
  getFeeForMessage: 6_000,
  getSignatureStatuses: 3_000,
  getSignaturesForAddress: 5_000,
  getTokenAccountBalance: 2_000,
  getTokenAccountsByOwner: 3_000,
  getProgramAccounts: 3_000,
  getEpochInfo: 5_000,
  getEpochSchedule: 30_000,
  getStakeActivation: 3_000,
  getSupply: 30_000,
  getTokenLargestAccounts: 10_000,
  getVoteAccounts: 30_000,
  isBlockhashValid: 3_000,
  getTransaction: 5_000,
};

const readCache = new Map<unknown, { at: number; status: number; body: unknown }>();

function cacheKey(method: string, params: unknown): string {
  return `${method}:${JSON.stringify(params ?? [])}`;
}

function isCacheable(method: string): boolean {
  return Object.prototype.hasOwnProperty.call(READ_CACHE_TTL_MS, method);
}

// Coalesce identical in-flight requests so N concurrent copies of the same
// getBalance/getTokenAccountsByOwner hit upstream once instead of N times.
const inflight = new Map<string, Promise<{ status: number; data: unknown }>>();

// Concurrency limiter toward Helius. Free plans cap burst at a few req/sec,
// so serialise just enough to never trip it on a dashboard-load.
const MAX_UPSTREAM_IN_FLIGHT = 4;
let upstreamInFlight = 0;
const upstreamQueue: Array<() => void> = [];

async function acquireUpstream(): Promise<void> {
  if (upstreamInFlight < MAX_UPSTREAM_IN_FLIGHT) {
    upstreamInFlight++;
    return;
  }
  await new Promise<void>((resolve) => upstreamQueue.push(resolve));
  upstreamInFlight++;
}

function releaseUpstream(): void {
  upstreamInFlight--;
  const next = upstreamQueue.shift();
  if (next) next();
}

async function doFetchHelius(
  method: string,
  params: unknown,
  id: unknown,
): Promise<{ status: number; data: unknown }> {
  await acquireUpstream();
  try {
    const rpcResponse = await fetch(HELIUS_RPC_URL as string, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: id || 1,
        method,
        params: params || [],
      }),
    });

    const text = await rpcResponse.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text || rpcResponse.statusText };
    }
    return { status: rpcResponse.status, data };
  } finally {
    releaseUpstream();
  }
}

const RATE_LIMIT_WINDOW_MS = 60_000;
// Generous because the caching + coalescing above protect upstream. The old
// blunt 120/min budget was a primary source of the 429s.
const RATE_LIMIT_MAX = 5000;
const requestCounts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxLimit: number): boolean {
  const now = Date.now();
  const entry = requestCounts.get(key);
  if (!entry || now > entry.resetAt) {
    requestCounts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  entry.count++;
  return entry.count <= maxLimit;
}

// Fetch from upstream with caching + coalescing, falling back to a raw call
// for non-cacheable methods.
export function fetchUpstream(
  method: string,
  params: unknown,
  id: unknown,
): Promise<{ status: number; data: unknown }> {
  const key = cacheKey(method, params);

  if (isCacheable(method)) {
    const cached = readCache.get(key);
    if (cached && Date.now() - cached.at < READ_CACHE_TTL_MS[method]) {
      return Promise.resolve({ status: cached.status, data: cached.body });
    }

    const existing = inflight.get(key);
    if (existing) return existing;
  }

  const request = doFetchHelius(method, params, id).then((result) => {
    // Cache only successful reads; never cache errors or 429 responses.
    if (isCacheable(method) && result.status === 200) {
      readCache.set(key, {
        at: Date.now(),
        status: result.status,
        body: result.data,
      });
    }
    return result;
  });

  if (isCacheable(method)) {
    inflight.set(key, request);
    request
      .finally(() => inflight.delete(key))
      .catch(() => {
        /* coalescing cleanup — doFetchHelius already resolves, never rejects */
      });
  }
  return request;
}

/** Test-only helper: clears the in-memory read cache and in-flight coalescing
 *  state so unit tests get an isolated start. */
export function _resetRpcCachesForTests(): void {
  readCache.clear();
  inflight.clear();
}

router.post("/", async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";
  const walletAddress = req.headers["x-wallet-address"] as string | undefined;
  const deviceId = req.headers["x-device-id"] as string | undefined;

  // Massive limit for raw IPs to protect against basic DDoS but allow CGNAT
  if (!checkRateLimit(`ip:${clientIp}`, 20000)) {
    res.setHeader("Retry-After", "5");
    return res.status(429).json({ error: "Global IP rate limit exceeded", retryAfter: 5 });
  }

  // Functional limit keyed by specific user/device
  let specificKey = `ip_strict:${clientIp}`;
  if (walletAddress) {
    specificKey = `wallet:${walletAddress}`;
  } else if (deviceId) {
    specificKey = `device:${deviceId}`;
  }

  if (!checkRateLimit(specificKey, RATE_LIMIT_MAX)) {
    // Let the frontend honour an appropriate backoff instead of hammering.
    res.setHeader("Retry-After", "5");
    return res.status(429).json({ error: "Rate limit exceeded", retryAfter: 5 });
  }

  if (!HELIUS_RPC_URL) {
    return res.status(500).json({ error: "RPC endpoint not configured" });
  }

  const { method, params } = req.body;

  if (!method || !ALLOWED_METHODS.has(method)) {
    return res.status(400).json({
      error: `Method "${method}" is not allowed`,
    });
  }

  try {
    const result = await fetchUpstream(method, params, req.body.id || 1);
    res.status(result.status).json(result.data);
  } catch (error) {
    logger.error(`RPC proxy error for ${method}:`, error);
    res.status(502).json({ error: "RPC request failed" });
  }
});

router.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    rpcConfigured: !!HELIUS_RPC_URL,
    wsConfigured: !!HELIUS_WS_URL,
  });
});

export default router;
