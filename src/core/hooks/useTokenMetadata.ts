import { useState, useEffect, useMemo } from "react";

const JUPITER_SEARCH_API = "https://lite-api.jup.ag/tokens/v2/search";
const LOGO_DEV_PUBLIC_KEY = "pk_GMJ8ZhrLSp6zLiaFHvI4uA";

const COMMON_TOKENS: Record<
  string,
  { symbol: string; name: string; decimals: number }
> = {
  So11111111111111111111111111111111111111112: {
    symbol: "SOL",
    name: "Solana",
    decimals: 9,
  },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
    symbol: "USDC",
    name: "USD Coin",
    decimals: 6,
  },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: {
    symbol: "JUP",
    name: "Jupiter",
    decimals: 6,
  },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: {
    symbol: "USDT",
    name: "Tether",
    decimals: 6,
  },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
    symbol: "BONK",
    name: "Bonk",
    decimals: 5,
  },
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs": {
    symbol: "WIF",
    name: "dogwifhat",
    decimals: 6,
  },
  "6p6xgHyF7AeE6TZkJRmBVJmN9hJDduVhKdcgLxn7x4YX": {
    symbol: "TRUMP",
    name: "Official Trump",
    decimals: 6,
  },
};

export interface TokenMetadata {
  symbol: string;
  name: string;
  logoURI: string;
  decimals: number;
  fallbackURIs: string[];
  usdPrice?: number;
}

const cache = new Map<string, TokenMetadata>();

function buildCoinbaseUrl(symbol: string): string {
  return `https://coinbase.com/assets/${symbol.toLowerCase()}/icon.png`;
}
function buildLogoDevUrl(symbol: string): string {
  return `https://img.logo.dev/crypto/${symbol.toLowerCase()}?token=${LOGO_DEV_PUBLIC_KEY}&retina=true`;
}

export function useTokenMetadata(mints: string[]) {
  const mintsKey = [...new Set(mints.filter(Boolean))].sort().join(",");
  const [fetched, setFetched] = useState<Record<string, TokenMetadata>>({});

  useEffect(() => {
    if (!mintsKey) return;
    const mintsList = mintsKey.split(",");
    const unknown = mintsList.filter((m) => !cache.has(m));
    if (unknown.length === 0) return;

    unknown.forEach(async (mint) => {
      const common = COMMON_TOKENS[mint];
      const initialSymbol = common?.symbol || `${mint.slice(0, 4)}`;
      const initialName = common?.name || mint;

      const initial: TokenMetadata = {
        symbol: initialSymbol,
        name: initialName,
        logoURI: "/images/solana.svg",
        decimals: common?.decimals ?? 6,
        fallbackURIs: ["/images/solana.svg"],
      };
      cache.set(mint, initial);
      setFetched((prev) => ({ ...prev, [mint]: initial }));

      try {
        const res = await fetch(`${JUPITER_SEARCH_API}?query=${mint}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const list = await res.json();
        const data = Array.isArray(list) ? list[0] : null;
        if (!data) throw new Error("Token not found in search");

        const symbol = data?.symbol?.toUpperCase() || initialSymbol;
        const name = data?.name || initialName;
        const decimals = data?.decimals ?? initial.decimals;
        const icon = data?.icon || "";
        const usdPrice = data?.usdPrice ? parseFloat(data.usdPrice) : undefined;

        const coinbaseUrl = buildCoinbaseUrl(symbol);
        const logoDevUrl = buildLogoDevUrl(symbol);

        const meta: TokenMetadata = {
          symbol,
          name,
          logoURI: icon || initial.logoURI,
          decimals,
          fallbackURIs: [coinbaseUrl, logoDevUrl, "/images/solana.svg"],
          usdPrice,
        };
        cache.set(mint, meta);
        setFetched((prev) => ({ ...prev, [mint]: meta }));
      } catch (err) {
        console.warn("[useTokenMetadata] fetch failed for", mint, err);
      }
    });
  }, [mintsKey]);

  const metadata = useMemo(() => {
    if (!mintsKey) return {};
    const result: Record<string, TokenMetadata> = { ...fetched };
    for (const m of mintsKey.split(",")) {
      const cached = cache.get(m);
      if (cached && !result[m]) result[m] = cached;
    }
    return result;
  }, [mintsKey, fetched]);

  return { metadata };
}
