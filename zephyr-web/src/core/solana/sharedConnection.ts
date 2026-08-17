import { Connection } from "@solana/web3.js";
import { endpoint, wsEndpoint } from "../config/solanaWallet";
import { getDeviceId, getCurrentWalletAddress } from "./identity";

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
    sharedConnection = new Connection(endpoint, {
      commitment: "confirmed",
      wsEndpoint: wsEndpoint,
      fetch: (input: RequestInfo | URL, init?: RequestInit) => {
        const fetchOptions = init || {};
        
        // Use Headers API to safely merge standard and custom headers
        const headers = new Headers(fetchOptions.headers);
        headers.set("x-device-id", getDeviceId());
        
        const wallet = getCurrentWalletAddress();
        if (wallet) {
          headers.set("x-wallet-address", wallet);
        }
        
        fetchOptions.headers = headers;
        return fetch(input, fetchOptions);
      },
    });
  }
  return sharedConnection;
}