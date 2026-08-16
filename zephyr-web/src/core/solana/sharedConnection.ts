import { Connection } from "@solana/web3.js";
import { endpoint } from "../config/solanaWallet";

// ── Shared RPC connection ───────────────────────────────────────────────────
// Every hook/modal used to call `new Connection(endpoint, "confirmed")`, which
// opened a fresh RPC + WebSocket channel to the backend proxy for each consumer
// (useUserVaults, WithdrawModal, CallTradeModal, ...). With a handful of those
// mounted, a single user could fan out several connections' worth of reads and
// drive up the proxy / Helius request rate (contributing to 429s). Reusing one
// instance keeps a single channel for the whole app.

let sharedConnection: Connection | null = null;

/**
 * Returns a single, lazily-created RPC Connection shared across the app.
 * All consumers get the same instance, so opening a modal or dashboard never
 * spins up another websocket/channel to the proxy.
 */
export function getSharedConnection(): Connection {
  if (!sharedConnection) {
    sharedConnection = new Connection(endpoint, "confirmed");
  }
  return sharedConnection;
}