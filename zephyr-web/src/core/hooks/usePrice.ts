import { useQuery } from "@tanstack/react-query";
import { authFetch } from "../query/authClient";

export function useSolPrice() {
  return useQuery({
    queryKey: ["sol-price"],
    queryFn: async () => {
      const response = await authFetch<{ success: boolean; data: { price: number } }>(
        "/api/market/price/sol"
      );
      return response.data.price;
    },
    refetchInterval: 30000, // Refresh every 30s
  });
}
