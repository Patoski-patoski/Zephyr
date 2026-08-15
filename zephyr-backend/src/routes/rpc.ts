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

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 120;
const requestCounts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = requestCounts.get(ip);
  if (!entry || now > entry.resetAt) {
    requestCounts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  entry.count++;
  return entry.count <= RATE_LIMIT_MAX;
}

router.post("/", async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || "unknown";

  if (!checkRateLimit(clientIp)) {
    return res.status(429).json({ error: "Rate limit exceeded" });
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
    const rpcResponse = await fetch(HELIUS_RPC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: req.body.id || 1,
        method,
        params: params || [],
      }),
    });

    if (!rpcResponse.ok) {
      const text = await rpcResponse.text();
      let errorData;
      try {
        errorData = JSON.parse(text);
      } catch (e) {
        errorData = { error: text || rpcResponse.statusText };
      }
      return res.status(rpcResponse.status).json(errorData);
    }

    const data = await rpcResponse.json();
    res.json(data);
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
