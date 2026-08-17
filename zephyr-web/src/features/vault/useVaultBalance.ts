import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../../core/query/queryKeys";
import { PublicKey } from "@solana/web3.js";
import { getVaultTotalSolBalance } from "../master/vaultBalance";
import { getSharedConnection } from "../../core/solana/sharedConnection";

export const useVaultBalance = (address?: string) => {
  const connection = getSharedConnection();

  return useQuery({
    queryKey: address
      ? queryKeys.vault.balance(address)
      : ["vault", "balance", "empty"],
    queryFn: async () => {
      if (!address) throw new Error("No address provided");
      const publicKey = new PublicKey(address);
      return await getVaultTotalSolBalance(connection, publicKey);
    },
    enabled: !!address,
    staleTime: 25000,
    refetchInterval: 60000,
    refetchIntervalInBackground: false,
  });
};
