import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authFetch } from "../../core/query/authClient";
import { useWallet } from "@solana/wallet-adapter-react";
import { useState, useCallback, useEffect, useMemo } from "react";
import { PublicKey } from "@solana/web3.js";
import { useGeneralContext } from "../../Context/GeneralContext";
import { useSolPrice } from "../../core/hooks/usePrice";
import { getVaultTotalSolBalance } from "./vaultBalance";
import { getSharedConnection } from "../../core/solana/sharedConnection";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export type PositionStateType = "open" | "closed" | "partialClosed";

export const PositionState: Record<string, PositionStateType> = {
  Open: "open",
  Closed: "closed",
  PartialClosed: "partialClosed",
};

export interface PositionData {
  positionId: number;
  assetMint: string;
  state: PositionStateType;
  entryPrice: number;
  size: number;
  realizedProfit: number;
  profitTaken: boolean;
  openedAt: number;
  lastUpdated: number;
}

export interface MasterVault {
  id: string;
  vaultPda: string;
  masterWallet: string;
  successFeeBps: number;
  volumeFeeBps: number;
  totalVolume: string; // BigInt from backend
  totalFeesEarned: string; // BigInt from backend
  totalTrades: number;
  isPaused: boolean;
  currentTier: number;
  takeProfitTriggerBps?: number;
  stopLossTriggerBps?: number;
  balance?: number; // In SOL
  positionCounter?: number;
  activePositions: PositionData[];
  physicalPositions?: { mint: string; amount: number; decimals: number }[];
  totalRealizedProfit?: string;
  createdAt: string;
  updatedAt: string;
  _count?: {
    copierVaults: number;
  };
}

export interface CopierVault {
  id: string;
  vaultPda: string;
  copierWallet: string;
  masterExecutionVaultPda: string;
  balance: string; // BigInt from backend
  totalDeposited: string; // BigInt from backend
  totalRealizedProfit?: string;
  isPaused: boolean;
  actualBalance?: number; // In SOL (on-chain)
  maxTradeSizePct?: number | string;
  maxLossPct?: number | string;
  maxDrawdownPct?: number | string;
  updatedAt: string;
}

export function useUserVaults() {
  const { publicKey } = useWallet();
  const { setHasMatervalt } = useGeneralContext();
  const queryClient = useQueryClient();
  const [connection] = useState(() => getSharedConnection());
  const { data: solPrice } = useSolPrice();
  const currentPrice = solPrice?.price ?? 150;

  const { data: masterVault, isLoading: loadingMaster } = useQuery({
    queryKey: ["master-vault", publicKey?.toBase58()],
    queryFn: async () => {
      if (!publicKey) return null;
      try {
        const res = await authFetch<{ success: boolean; data: MasterVault }>(
          `/api/v1/vaults/master/${publicKey.toBase58()}`,
        );
        if (res.success && res.data) {
          const vaultPubkey = new PublicKey(res.data.vaultPda);
          const balance = await getVaultTotalSolBalance(
            connection,
            vaultPubkey,
          );

          // Fetch all physical token balances (The Solscan Source of Truth)
          const [tokenAccounts, token2022Accounts] = await Promise.all([
            connection.getParsedTokenAccountsByOwner(vaultPubkey, {
              programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
            }),
            connection.getParsedTokenAccountsByOwner(vaultPubkey, {
              programId: new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"),
            })
          ]);

          const allAccounts = [...tokenAccounts.value, ...token2022Accounts.value];

          const physicalPositions = allAccounts
            .map((ta) => {
              const info = ta.account.data.parsed.info;
              // Use uiAmount if available, otherwise compute from raw amount and decimals
              const uiAmount = info.tokenAmount.uiAmount ?? (
                info.tokenAmount.amount && info.tokenAmount.decimals
                  ? Number(info.tokenAmount.amount) / Math.pow(10, info.tokenAmount.decimals)
                  : 0
              );
              return {
                mint: info.mint,
                amount: uiAmount,
                decimals: info.tokenAmount.decimals,
              };
            })
            .filter(
              (pos) =>
                pos.amount > 0 &&
                pos.mint !== SOL_MINT &&
                pos.mint !== USDC_MINT,
            );

          return { ...res.data, balance, physicalPositions };
        }
        return null;
      } catch {
        return null;
      }
    },
    enabled: !!publicKey,
    staleTime: 25_000,
    refetchInterval: 30000,
  });

  // Sync hasMaterVault state with context
  useEffect(() => {
    if (masterVault) {
      setHasMatervalt(true);
    } else if (!loadingMaster && publicKey) {
      setHasMatervalt(false);
    }
  }, [masterVault, loadingMaster, publicKey, setHasMatervalt]);

  const { data: copierVaults, isLoading: loadingCopiers } = useQuery({
    queryKey: ["copier-vaults", publicKey?.toBase58()],
    queryFn: async () => {
      if (!publicKey) return [];
      try {
        const res = await authFetch<{ success: boolean; data: CopierVault[] }>(
          `/api/v1/vaults/copier/${publicKey.toBase58()}`,
        );
        if (res.success && res.data) {
          // Fetch balances sequentially with a small delay to avoid RPC burst
          const enrichedVaults: typeof res.data[0][] = [];
          for (const v of res.data) {
            const balance = await getVaultTotalSolBalance(
              connection,
              new PublicKey(v.vaultPda),
            );
            enrichedVaults.push({ ...v, actualBalance: balance });
            // Stagger requests: 200ms between each vault to avoid hitting rate limits
            if (res.data.indexOf(v) < res.data.length - 1) {
              await new Promise((r) => setTimeout(r, 200));
            }
          }
          return enrichedVaults;
        }
        return [];
      } catch {
        return null;
      }
    },
    enabled: !!publicKey,
    staleTime: 25_000,
    refetchInterval: 60000,
  });

  const { data: managedCopierVaults, isLoading: loadingManaged } = useQuery({
    queryKey: ["managed-copier-vaults", publicKey?.toBase58()],
    queryFn: async () => {
      if (!publicKey) return [];
      try {
        const res = await authFetch<{ success: boolean; data: CopierVault[] }>(
          `/api/v1/vaults/master/${publicKey.toBase58()}/copiers`,
        );
        if (res.success && res.data) {
          // Fetch balances sequentially with a small delay to avoid RPC burst
          const enrichedVaults: typeof res.data[0][] = [];
          for (const v of res.data) {
            const balance = await getVaultTotalSolBalance(
              connection,
              new PublicKey(v.vaultPda),
            );
            enrichedVaults.push({ ...v, actualBalance: balance });
            if (res.data.indexOf(v) < res.data.length - 1) {
              await new Promise((r) => setTimeout(r, 200));
            }
          }
          return enrichedVaults;
        }
        return [];
      } catch {
        return null;
      }
    },
    enabled: !!publicKey,
    staleTime: 25_000,
    refetchInterval: 60000,
  });

  const refetchAll = useCallback(async () => {
    if (!publicKey) return;
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["master-vault", publicKey.toBase58()],
      }),
      queryClient.invalidateQueries({
        queryKey: ["copier-vaults", publicKey.toBase58()],
      }),
      queryClient.invalidateQueries({
        queryKey: ["managed-copier-vaults", publicKey.toBase58()],
      }),
    ]);
  }, [queryClient, publicKey]);

  const metrics = useMemo(() => {
    if (!masterVault) return null;

    const masterBalanceUsd = (masterVault.balance || 0) * currentPrice;
    const managedCopiersBalanceUsd = (managedCopierVaults || []).reduce(
      (sum, v) => sum + (v.actualBalance || 0) * currentPrice,
      0,
    );
    const totalAumUsd = masterBalanceUsd + managedCopiersBalanceUsd;
    const totalVolumeUsd = masterVault.totalVolume
      ? parseFloat(masterVault.totalVolume) / 1e6
      : 0;

    return {
      totalAumUsd,
      totalVolumeUsd,
      masterBalanceUsd,
      masterBalanceSol: masterVault.balance || 0,
      totalCopiers: masterVault._count?.copierVaults || 0,
    };
  }, [masterVault, managedCopierVaults, currentPrice]);

  return {
    masterVault,
    copierVaults,
    managedCopierVaults,
    metrics,
    isLoading: loadingMaster || loadingCopiers || loadingManaged,
    refetchAll,
  };
}
