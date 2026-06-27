import { useQuery } from "@tanstack/react-query";
import { authFetch } from "../../../../../../core/query/authClient";

export interface FirstCaller {
  id: string;
  vaultPda: string;
  signature: string;
  tokenIn: string;
  tokenOut: string;
  tokenOutSymbol: string | null;
  amountInDecimal: string;
  amountOutDecimal: string;
  entryPrice: number;
  currentPrice: number | null;
  multiple: number | null;
  roi: number | null;
  priceAvailable: boolean;
  executedAt: string;
  isFirstCaller: boolean;
  masterExecutionVault: {
    masterWallet: string;
    vaultPda: string;
    currentTier: number;
    user: {
      displayName: string | null;
      avatar: string | null;
    };
  };
}

interface FirstCallersResponse {
  success: boolean;
  data: FirstCaller[];
}

export function useFirstCallers(limit = 10, days = 7) {
  return useQuery({
    queryKey: ["first-callers", limit, days],
    queryFn: async () => {
      const response = await authFetch<FirstCallersResponse>(
        `/api/v1/trades/first-callers?limit=${limit}&days=${days}`,
      );
      if (!response.success) throw new Error("Failed to fetch first callers");
      return response.data ?? [];
    },
    staleTime: 30000,
    refetchInterval: 60000,
  });
}
