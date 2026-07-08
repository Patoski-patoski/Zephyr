import { WalletAdapterNetwork } from "@solana/wallet-adapter-base";
import { CoinbaseWalletAdapter } from "@solana/wallet-adapter-wallets";

export const network: WalletAdapterNetwork =
  (import.meta.env.VITE_SOLANA_NETWORK as WalletAdapterNetwork) ||
  WalletAdapterNetwork.Mainnet;

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || "https://api.zephyrlabs.gg";

// Use the backend as an RPC proxy so the Helius key never leaves the server.
export const endpoint: string = `${API_BASE}/api/v1/rpc`;

export const isMockNetwork: boolean =
  endpoint.includes("devnet") ||
  endpoint.includes("testnet") ||
  endpoint.includes("localhost") ||
  endpoint.includes("127.0.0.1");

export const explorerClusterParam: string =
  network === WalletAdapterNetwork.Mainnet ? "" : `?cluster=${network}`;

export const wallets = [new CoinbaseWalletAdapter()];
