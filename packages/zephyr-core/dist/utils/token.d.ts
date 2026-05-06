import { Connection } from "@solana/web3.js";
export interface TokenMetadata {
    mint: string;
    symbol: string;
    decimals: number;
}
/**
 * Fetches token metadata (symbol and decimals) for a given mint address.
 * Uses local cache -> Jupiter API -> On-chain mint data.
 */
export declare function getTokenMetadata(connection: Connection, mintAddress: string): Promise<TokenMetadata>;
