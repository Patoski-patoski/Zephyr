import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../../core/query/queryKeys";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { useEffect } from "react";
import { getSharedConnection } from "../../core/solana/sharedConnection";

/**
 * Poll interval used as a reliable fallback. Some RPC endpoints / wallets don't
 * reliably deliver `onAccountChange` websocket push updates, so we also
 * periodically invalidate (refetch) the balance to keep the navbar live without
 * requiring a manual page refresh. Kept conservative — the websocket push and
 * post-mutation invalidation (in useVaultOperations) provide the fast path.
 */
const WALLET_BALANCE_POLL_MS = 30_000;

export const useWalletBalance = (address?: string) => {
  const connection = getSharedConnection();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!address) return;

    let publicKey: PublicKey;
    try {
      publicKey = new PublicKey(address);
    } catch {
      return;
    }

    // Live push updates when the RPC supports account-change subscriptions.
    const subscriptionId = connection.onAccountChange(
      publicKey,
      (accountInfo) => {
        queryClient.setQueryData(queryKeys.wallet.balance(address), {
          address,
          balance: accountInfo.lamports / LAMPORTS_PER_SOL,
        });
      },
      "confirmed",
    );

    // Fallback polling so the balance stays fresh even if the websocket never
    // fires (e.g. after a deposit/withdrawal that moved wallet SOL).
    const pollId = window.setInterval(() => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.wallet.balance(address),
      });
    }, WALLET_BALANCE_POLL_MS);

    return () => {
      connection.removeAccountChangeListener(subscriptionId);
      window.clearInterval(pollId);
    };
  }, [address, connection, queryClient]);

  return useQuery({
    queryKey: address
      ? queryKeys.wallet.balance(address)
      : ["wallet", "balance", "empty"],
    queryFn: async () => {
      if (!address) throw new Error("No address provided");
      const publicKey = new PublicKey(address);
      const lamports = await connection.getBalance(publicKey);
      return {
        address,
        balance: lamports / LAMPORTS_PER_SOL,
      };
    },
    enabled: !!address,
    // Refetch when the user tabs back in, as a belt-and-suspenders fallback.
    refetchOnWindowFocus: true,
  });
};
