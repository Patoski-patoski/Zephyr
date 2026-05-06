import { Connection, PublicKey } from "@solana/web3.js";
import logger from "../config/logger";

const log = logger.child({ module: "TokenUtils" });

export interface TokenMetadata {
  mint: string;
  symbol: string;
  decimals: number;
}

const METADATA_CACHE = new Map<string, TokenMetadata>();

// Native SOL isn't technically an SPL token but we represent it here
const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

const WELL_KNOWN_TOKENS: Record<string, Omit<TokenMetadata, "mint">> = {
  [SOL_MINT]: { symbol: "SOL", decimals: 9 },
  [USDC_MINT]: { symbol: "USDC", decimals: 6 },
  [USDT_MINT]: { symbol: "USDT", decimals: 6 },
};

/**
 * Fetches token metadata (symbol and decimals) for a given mint address.
 * Uses local cache -> Jupiter API -> On-chain mint data.
 */
export async function getTokenMetadata(
  connection: Connection,
  mintAddress: string
): Promise<TokenMetadata> {
  if (METADATA_CACHE.has(mintAddress)) {
    return METADATA_CACHE.get(mintAddress)!;
  }

  if (WELL_KNOWN_TOKENS[mintAddress]) {
    const meta = { mint: mintAddress, ...WELL_KNOWN_TOKENS[mintAddress] };
    METADATA_CACHE.set(mintAddress, meta);
    return meta;
  }

  try {
    // 1. Try Jupiter API (fastest way to get symbols for mainstream tokens)
    const jupResponse = await fetch(`https://api.jup.ag/tokens/v2/search?query=${mintAddress}&limit=1`);
    if (jupResponse.ok) {
      const data = (await jupResponse.json()) as Array<{ symbol: string; decimals: number }>;
      if (data && data.length > 0) {
        const meta: TokenMetadata = {
          mint: mintAddress,
          symbol: data[0].symbol.toUpperCase(),
          decimals: data[0].decimals,
        };
        METADATA_CACHE.set(mintAddress, meta);
        return meta;
      }
    }
  } catch (err) {
    log.debug("Jupiter metadata fetch failed, falling back to on-chain", { mintAddress });
  }

  try {
    // 2. Fallback to on-chain mint info (guaranteed decimals, but no symbol)
    const mintPubkey = new PublicKey(mintAddress);
    const info = await connection.getParsedAccountInfo(mintPubkey);
    
    if (info.value && "parsed" in info.value.data) {
      const parsed = info.value.data.parsed;
      if (parsed.type === "mint") {
        const decimals = parsed.info.decimals;
        const meta: TokenMetadata = {
          mint: mintAddress,
          symbol: mintAddress.slice(0, 4).toUpperCase(), // Use start of address as fallback symbol
          decimals: decimals,
        };
        METADATA_CACHE.set(mintAddress, meta);
        return meta;
      }
    }
  } catch (err) {
    log.error("Failed to fetch token decimals on-chain", { mintAddress, err: (err as Error).message });
  }

  // Final fallback
  return {
    mint: mintAddress,
    symbol: mintAddress.slice(0, 4).toUpperCase(),
    decimals: 9,
  };
}
