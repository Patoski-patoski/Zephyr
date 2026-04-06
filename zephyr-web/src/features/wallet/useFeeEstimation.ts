import { useConnection } from "@solana/wallet-adapter-react";
import { useQuery } from "@tanstack/react-query";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { authFetch } from "../../core/query/authClient";

/**
 * Hook to estimate the network fee for a standard SOL transfer.
 * While dynamic fee estimation can be complex, for a standard 
 * Transfer/Deposit, the base fee is usually 0.000005 SOL (5000 lamports).
 * In periods of congestion, this might rise.
 */
export function useFeeEstimation() {
  const { connection } = useConnection();

  return useQuery({
    queryKey: ["network-fee"],
    queryFn: async () => {
      try {
        // Get the latest fees for the cluster
        const { feeCalculator } = await connection.getRecentBlockhash();
        if (feeCalculator) {
          return feeCalculator.lamportsPerSignature / LAMPORTS_PER_SOL;
        }
        return 0.000005; // Default fallback
      } catch (err) {
        console.warn("Failed to fetch dynamic fee, using fallback", err);
        return 0.000005;
      }
    },
    // Refresh every minute
    refetchInterval: 60000,
  });
}

/**
 * Hook to fetch current SOL price in USD from our backend.
 * Our backend polls CoinGecko every 30s and caches in Redis to avoid rate limits.
 */
export function useSolPrice() {
  return useQuery({
    queryKey: ["sol-price"],
    queryFn: async () => {
      try {
        const response = await authFetch<{ success: boolean; price: number }>("/api/market/price/sol");
        return response.price;
      } catch (err) {
        console.warn("Failed to fetch SOL price from backend", err);
        return 150; // Fallback price
      }
    },
    refetchInterval: 30000, // Refresh every 30s
  });
}
