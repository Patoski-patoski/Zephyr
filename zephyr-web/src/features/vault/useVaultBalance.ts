import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../../core/query/queryKeys";
import { useConnection } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { getVaultTotalSolBalance } from "../master/vaultBalance";

export const useVaultBalance = (address?: string) => {
  const { connection } = useConnection();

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
    refetchInterval: 30000,
  });
};
