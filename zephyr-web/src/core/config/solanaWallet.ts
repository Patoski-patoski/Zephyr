import { WalletAdapterNetwork } from "@solana/wallet-adapter-base";
import { CoinbaseWalletAdapter } from "@solana/wallet-adapter-wallets";

export const network: WalletAdapterNetwork =
  (import.meta.env.VITE_SOLANA_NETWORK as WalletAdapterNetwork) ||
  WalletAdapterNetwork.Mainnet;

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "https://api.zephyrlabs.gg";

// Use the backend as an RPC proxy so the Helius key never leaves the server.
export const endpoint: string = `${API_BASE}/api/v1/rpc`;

// Explicitly derive the WS endpoint from the same port as HTTP.
// @solana/web3.js has a known behaviour: when no wsEndpoint is provided,
// it auto-derives one by adding +1 to the HTTP port (e.g. 3000 → 3001).
// Passing wsEndpoint explicitly prevents that.
export const wsEndpoint: string = endpoint.replace(/^http/, "ws");

export const isMockNetwork: boolean =
  !import.meta.env.VITE_DISABLE_MOCK &&
  (endpoint.includes("devnet") ||
    endpoint.includes("testnet") ||
    endpoint.includes("localhost") ||
    endpoint.includes("127.0.0.1"));

export const explorerClusterParam: string =
  network === WalletAdapterNetwork.Mainnet ? "" : `?cluster=${network}`;

export const wallets = [new CoinbaseWalletAdapter()];
