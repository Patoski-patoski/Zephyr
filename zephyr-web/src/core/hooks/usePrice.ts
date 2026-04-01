import { useQuery } from "@tanstack/react-query";

const HERMES_BASE_URL = "https://hermes.pyth.network";
const SOL_FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

export function useSolPrice() {
  return useQuery({
    queryKey: ["sol-price"],
    queryFn: async () => {
      const url = `${HERMES_BASE_URL}/v2/updates/price/latest?ids[]=${SOL_FEED_ID}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error("Failed to fetch price");
      const data = await response.json();
      const priceData = data.parsed[0].price;
      // Price = price * 10^expo
      const price = parseFloat(priceData.price) * Math.pow(10, priceData.expo);
      return price;
    },
    refetchInterval: 30000, // Refresh every 30s
  });
}
