// zephyr-web/src/features/trades/useTrades.ts

import { useQuery } from "@tanstack/react-query";
import { authFetch } from "../../core/query/authClient";

export interface Trade {
  id: string;
  signature: string;
  vaultPda: string;
  vaultType: "MASTER" | "COPIER";
  tokenIn: string;
  tokenOut: string;
  tokenInSymbol?: string;
  tokenOutSymbol?: string;
  amountInRaw: string;
  amountOutRaw: string;
  amountInDecimal: number;
  amountOutDecimal: number;
  slippage: number;
  oraclePrice?: number | null;
  status: "PENDING" | "CONFIRMED" | "FAILED";
  executedAt: string;
  confirmedAt?: string;
  masterTradeId?: string;
  masterExecutionVaultId?: string;
  copierVaultId?: string;
  masterExecutionVault?: {
    id: string;
    masterWallet: string;
    vaultPda: string;
    currentTier?: number;
    takeProfitTriggerBps?: number;
    takeProfitSellBps?: number;
    stopLossTriggerBps?: number;
    stopLossSellBps?: number;
    stopLossTriggered?: boolean;
    user?: {
      displayName?: string;
      avatar?: string;
    };
  };
  copierVault?: {
    id: string;
    vaultPda: string;
    takeProfitTriggerBps?: number;
    takeProfitSellBps?: number;
    stopLossTriggerBps?: number;
    stopLossSellBps?: number;
    stopLossTriggered?: boolean;
    copier?: {
      displayName?: string;
      avatar?: string;
      walletAddress?: string;
    };
  };
  copiedTrades?: Trade[];
}

export const TIER_LABELS: Record<number, string> = {
  1: "Community",
  2: "Verified",
  3: "Elite",
  4: "Alpha",
  5: "Institutional",
};

export const getTierLabel = (tier: number | undefined): string => {
  if (!tier || tier < 1 || tier > 5) return "Community";
  return TIER_LABELS[tier] || "Community";
};

export interface TradeStats {
  totalTrades: number;
  totalVolume: number;
  totalVolumeUsd: number;
  winningTrades: number;
  losingTrades: number;
  pendingTrades: number;
}

/**
 * Standard configuration for trades queries to ensure seamless navigation.
 * staleTime: 30 seconds (consider data fresh for 30s)
 * gcTime: 5 minutes (keep data in memory for 5m after unmount)
 */
const TRADES_QUERY_CONFIG = {
  staleTime: 30000,
  gcTime: 300000,
  refetchOnWindowFocus: false,
};

export const useRecentTrades = (limit = 20) => {
  const query = useQuery({
    queryKey: ["trades", "recent", limit],
    queryFn: async () => {
      const res = await authFetch<{ success: boolean; data: Trade[] }>(
        `/api/v1/trades/recent?limit=${limit}`,
      );
      if (!res.success) throw new Error("Failed to fetch recent trades");
      return res.data ?? [];
    },
    ...TRADES_QUERY_CONFIG,
  });

  return {
    trades: query.data ?? [],
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
};

export const useVaultTrades = (vaultPda: string, limit = 50) => {
  const query = useQuery({
    queryKey: ["trades", "vault", vaultPda, limit],
    queryFn: async () => {
      const res = await authFetch<{ success: boolean; data: Trade[] }>(
        `/api/v1/trades/vault/${vaultPda}?limit=${limit}`,
      );
      if (!res.success) throw new Error("Failed to fetch vault trades");
      return res.data ?? [];
    },
    enabled: !!vaultPda,
    ...TRADES_QUERY_CONFIG,
  });

  return {
    trades: query.data ?? [],
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
};

export const useMasterTrades = (masterWallet: string, limit = 50) => {
  const query = useQuery({
    queryKey: ["trades", "master", masterWallet, limit],
    queryFn: async () => {
      const res = await authFetch<{ success: boolean; data: Trade[] }>(
        `/api/v1/trades/master/${masterWallet}?limit=${limit}`,
      );
      if (!res.success) throw new Error("Failed to fetch master trades");
      return res.data ?? [];
    },
    enabled: !!masterWallet,
    ...TRADES_QUERY_CONFIG,
  });

  return {
    trades: query.data ?? [],
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
};

export const useCopierTrades = (copierWallet: string, limit = 50) => {
  const query = useQuery({
    queryKey: ["trades", "copier", copierWallet, limit],
    queryFn: async () => {
      const res = await authFetch<{ success: boolean; data: Trade[] }>(
        `/api/v1/trades/copier/${copierWallet}?limit=${limit}`,
      );
      if (!res.success) throw new Error("Failed to fetch copier trades");
      return res.data ?? [];
    },
    enabled: !!copierWallet,
    ...TRADES_QUERY_CONFIG,
  });

  return {
    trades: query.data ?? [],
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
};

export const useVaultStats = (vaultPda: string) => {
  const query = useQuery({
    queryKey: ["trades", "stats", vaultPda],
    queryFn: async () => {
      const res = await authFetch<{ success: boolean; data: TradeStats }>(
        `/api/v1/trades/vault/${vaultPda}/stats`,
      );
      if (!res.success) throw new Error("Failed to fetch vault stats");
      return res.data;
    },
    enabled: !!vaultPda,
    ...TRADES_QUERY_CONFIG,
  });

  return {
    stats: query.data ?? null,
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
};

export const useCopiedTrades = (masterSignature: string) => {
  const query = useQuery({
    queryKey: ["trades", "copied", masterSignature],
    queryFn: async () => {
      const res = await authFetch<{ success: boolean; data: Trade[] }>(
        `/api/v1/trades/master/${masterSignature}/copiers`,
      );
      if (!res.success) throw new Error("Failed to fetch copied trades");
      return res.data ?? [];
    },
    enabled: !!masterSignature,
    ...TRADES_QUERY_CONFIG,
  });

  return {
    copiedTrades: query.data ?? [],
    loading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: query.refetch,
  };
};
