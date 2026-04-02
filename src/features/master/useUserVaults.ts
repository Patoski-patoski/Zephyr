import { useQuery, useQueryClient } from "@tanstack/react-query";
import { authFetch } from "../../core/query/authClient";
import { useWallet } from "@solana/wallet-adapter-react";
import { useState, useCallback, useEffect } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import { endpoint } from "../../core/config/solanaWallet";
import { useAuthStore } from "../../features/auth/auth.store";
import { useGeneralContext } from "../../context/GeneralContext";

/* ------------------------------------------------ */
/* TYPES */
/* ------------------------------------------------ */

export enum PositionState {
  Closed = "Closed",
  Open = "Open",
  PartialClosed = "PartialClosed",
}

export interface PositionData {
  id: number;
  assetMint: string;
  state: PositionState;
  entryPrice: number;
  size: number;
  realizedProfit: number;
  lastUpdated: number;
}

export interface MasterVault {
  id: string;
  vaultPda: string;
  masterWallet: string;
  successFeeBps: number;
  volumeFeeBps: number;
  totalVolume: string;
  totalFeesEarned: string;
  totalTrades: number;
  isPaused: boolean;
  currentTier: number;
  balance?: number;
  positionCounter?: number;
  currentPosition?: PositionData;
}

export interface CopierVault {
  id: string;
  vaultPda: string;
  copierWallet: string;
  masterExecutionVaultPda: string;
  balance: string;
  totalDeposited: string;
  isPaused: boolean;
  actualBalance?: number;
}

/* ------------------------------------------------ */
/* HOOK */
/* ------------------------------------------------ */

export function useUserVaults() {
  const { publicKey } = useWallet();
  const { authenticated } = useAuthStore();
  const { setHasMatervalt } = useGeneralContext();

  const queryClient = useQueryClient();

  const [connection] = useState(
    () => new Connection(endpoint, "confirmed")
  );

  /* ------------------------------------------------ */
  /* RESET STATE ON WALLET DISCONNECT */
  /* ------------------------------------------------ */

  useEffect(() => {
    if (!publicKey) {
      setHasMatervalt(false);
    }
  }, [publicKey, setHasMatervalt]);

  /* ------------------------------------------------ */
  /* MASTER VAULT */
  /* ------------------------------------------------ */

  const {
    data: masterVault,
    isLoading: loadingMaster,
    isError: masterError,
    error: masterErrorData,
  } = useQuery({
    queryKey: ["master-vault", publicKey?.toBase58()],
    enabled: !!publicKey && authenticated,

    queryFn: async () => {
      if (!publicKey) return null;

      try {
        const res = await authFetch<{
          success: boolean;
          data: MasterVault;
        }>(`/api/vaults/master/${publicKey.toBase58()}`);

        if (res.success && res.data) {
          // ✅ VAULT EXISTS
          setHasMatervalt(true);

          const balance = await connection.getBalance(
            new PublicKey(res.data.vaultPda)
          );

          return {
            ...res.data,
            balance: balance / 1e9,
          };
        }

        // fallback
        setHasMatervalt(false);
        return null;
      } catch (e: any) {
        const message = e?.message || "";

        // ✅ EXPECTED CASE → NO VAULT
        if (
          e?.status === 404 ||
          message.includes("Master Execution Vault not found")
        ) {
          console.warn("No master vault found");

          setHasMatervalt(false); // 🔥 KEY STATE UPDATE
          return null;
        }

        // ❌ REAL ERROR
        console.error("Master vault fetch failed:", e);
        throw e;
      }
    },
  });

  /* ------------------------------------------------ */
  /* COPIER VAULTS */
  /* ------------------------------------------------ */

  const {
    data: copierVaults,
    isLoading: loadingCopiers,
    isError: copierError,
    error: copierErrorData,
  } = useQuery({
    queryKey: ["copier-vaults", publicKey?.toBase58()],
    enabled: !!publicKey && authenticated,

    queryFn: async () => {
      if (!publicKey) return [];

      try {
        const res = await authFetch<{
          success: boolean;
          data: CopierVault[];
        }>(`/api/vaults/copier/${publicKey.toBase58()}`);

        if (res.success && res.data) {
          const enrichedVaults = await Promise.all(
            res.data.map(async (v) => {
              const balance = await connection.getBalance(
                new PublicKey(v.vaultPda)
              );

              return {
                ...v,
                actualBalance: balance / 1e9,
              };
            })
          );

          return enrichedVaults;
        }

        return [];
      } catch (e: any) {
        if (
          e?.status === 404 ||
          e?.message?.includes("not found")
        ) {
          return [];
        }

        console.error("Copier vaults fetch failed:", e);
        throw e;
      }
    },
  });

  /* ------------------------------------------------ */
  /* REFETCH */
  /* ------------------------------------------------ */

  const refetchAll = useCallback(async () => {
    if (!publicKey) return;

    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["master-vault", publicKey.toBase58()],
      }),
      queryClient.invalidateQueries({
        queryKey: ["copier-vaults", publicKey.toBase58()],
      }),
    ]);
  }, [queryClient, publicKey]);

  /* ------------------------------------------------ */
  /* RETURN */
  /* ------------------------------------------------ */

  return {
    masterVault,
    copierVaults,

    isLoading: loadingMaster || loadingCopiers,

    // expose errors (only real ones)
    isError: masterError || copierError,
    error: masterErrorData || copierErrorData,

    refetchAll,
  };
}