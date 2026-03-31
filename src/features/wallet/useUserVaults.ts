import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../../core/query/queryKeys";
import { fetchUserVaults } from "../../api/vault.types";

export const useUserVaults = (address?: string) => {
  return useQuery({
    queryKey: address ? queryKeys.user.vaults(address) : ["user", "vaults", "empty"],
    queryFn: () => fetchUserVaults(address!),
    enabled: !!address,
  });
};
