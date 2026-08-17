import { useQuery } from "@tanstack/react-query";
import { authFetch } from "../../core/query/authClient";

export const useMaxWithdrawable = (vaultAddress?: string) => {
  return useQuery({
    queryKey: vaultAddress
      ? ["vault", "max-withdrawable", vaultAddress]
      : ["vault", "max-withdrawable", "empty"],
    queryFn: async () => {
      if (!vaultAddress) throw new Error("No vault address provided");
      const res = await authFetch<{
        success: boolean;
        maxWithdrawable: number;
      }>(`/api/v1/vaults/${vaultAddress}/max-withdrawable`);
      if (!res.success) throw new Error("Failed to fetch max withdrawable");
      return res.maxWithdrawable;
    },
    enabled: !!vaultAddress,
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
  });
};
