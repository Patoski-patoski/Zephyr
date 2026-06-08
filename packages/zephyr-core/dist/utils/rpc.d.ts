import { Connection, ParsedTransactionWithMeta } from "@solana/web3.js";
export declare class BatchNotSupportedError extends Error {
    constructor(msg: string);
}
declare class TokenBucket {
    private maxTokens;
    private refillRate;
    private tokens;
    private lastRefill;
    constructor(maxTokens: number, refillRate: number);
    private refill;
    consume(): Promise<void>;
}
export declare function fetchParsedTransaction(connection: Connection, signature: string, bucket?: TokenBucket): Promise<ParsedTransactionWithMeta | null>;
export declare function fetchBatchParsedTransactions(connection: Connection, signatures: string[], bucket?: TokenBucket, batchSize?: number): Promise<(ParsedTransactionWithMeta | null)[]>;
export {};
