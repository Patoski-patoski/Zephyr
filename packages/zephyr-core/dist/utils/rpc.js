"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BatchNotSupportedError = void 0;
exports.fetchParsedTransaction = fetchParsedTransaction;
exports.fetchBatchParsedTransactions = fetchBatchParsedTransactions;
const logger_1 = __importDefault(require("../config/logger"));
const log = logger_1.default.child({ module: "RPC" });
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_PER_SEC = 10;
const MAX_RETRIES = 5;
const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30000;
class BatchNotSupportedError extends Error {
    constructor(msg) {
        super(msg);
        this.name = "BatchNotSupportedError";
    }
}
exports.BatchNotSupportedError = BatchNotSupportedError;
class TokenBucket {
    constructor(maxTokens, refillRate) {
        this.maxTokens = maxTokens;
        this.refillRate = refillRate;
        this.tokens = maxTokens;
        this.lastRefill = Date.now();
    }
    refill() {
        const now = Date.now();
        const elapsed = (now - this.lastRefill) / 1000;
        this.tokens = Math.min(this.maxTokens, this.tokens + elapsed * this.refillRate);
        this.lastRefill = now;
    }
    async consume() {
        this.refill();
        if (this.tokens >= 1) {
            this.tokens -= 1;
            return;
        }
        const waitMs = ((1 - this.tokens) / this.refillRate) * 1000;
        await new Promise((r) => setTimeout(r, waitMs));
        this.tokens = 0;
        this.lastRefill = Date.now();
    }
}
const defaultBucket = new TokenBucket(RATE_LIMIT_MAX, RATE_LIMIT_PER_SEC);
function getErrorKind(err) {
    const msg = err?.message?.toLowerCase() || "";
    if (msg.includes("429") || msg.includes("too many requests") || msg.includes("rate limit")) {
        return "rate_limit";
    }
    if (msg.includes("403") || msg.includes("batch requests are only available for paid plans")) {
        return "batch_not_supported";
    }
    if (msg.includes("413") || msg.includes("payload too large")) {
        return "payload_too_large";
    }
    return "other";
}
function backoffMs(attempt) {
    const jitter = Math.random() * 1000;
    return Math.min(BASE_BACKOFF_MS * Math.pow(2, attempt - 1) + jitter, MAX_BACKOFF_MS);
}
async function fetchParsedTransaction(connection, signature, bucket = defaultBucket) {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        await bucket.consume();
        try {
            const tx = await connection.getParsedTransaction(signature, {
                commitment: "confirmed",
                maxSupportedTransactionVersion: 0,
            });
            return tx;
        }
        catch (err) {
            const kind = getErrorKind(err);
            if (kind === "rate_limit" && attempt < MAX_RETRIES) {
                const wait = backoffMs(attempt);
                log.warn(`RPC 429 on attempt ${attempt}, retrying in ${Math.round(wait)}ms`, { signature });
                await new Promise((r) => setTimeout(r, wait));
                continue;
            }
            if (kind === "batch_not_supported") {
                throw new BatchNotSupportedError(err.message);
            }
            if (attempt < MAX_RETRIES) {
                const wait = backoffMs(attempt);
                log.debug(`RPC error on attempt ${attempt}, retrying in ${Math.round(wait)}ms`, {
                    signature,
                    error: err.message,
                });
                await new Promise((r) => setTimeout(r, wait));
                continue;
            }
            throw err;
        }
    }
    throw new Error(`Failed to fetch transaction ${signature} after ${MAX_RETRIES} attempts`);
}
async function fetchBatchParsedTransactions(connection, signatures, bucket = defaultBucket, batchSize = 20) {
    if (signatures.length === 0)
        return [];
    const results = [];
    for (let i = 0; i < signatures.length; i += batchSize) {
        const batch = signatures.slice(i, i + batchSize);
        for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
            await bucket.consume();
            try {
                const txs = await connection.getParsedTransactions(batch, {
                    commitment: "confirmed",
                    maxSupportedTransactionVersion: 0,
                });
                results.push(...txs);
                break;
            }
            catch (err) {
                const kind = getErrorKind(err);
                if (kind === "rate_limit" && attempt < MAX_RETRIES) {
                    const wait = backoffMs(attempt);
                    log.warn(`RPC 429 on batch attempt ${attempt}, retrying in ${Math.round(wait)}ms`);
                    await new Promise((r) => setTimeout(r, wait));
                    continue;
                }
                if (kind === "batch_not_supported") {
                    throw new BatchNotSupportedError(err.message);
                }
                if (kind === "payload_too_large" && batchSize > 1) {
                    const smaller = Math.max(1, Math.floor(batchSize / 2));
                    log.warn("RPC 413 Payload Too Large — reducing batch size", { from: batchSize, to: smaller });
                    const retry = await fetchBatchParsedTransactions(connection, batch, bucket, smaller);
                    results.push(...retry);
                    break;
                }
                if (attempt < MAX_RETRIES) {
                    const wait = backoffMs(attempt);
                    log.debug(`RPC error on batch attempt ${attempt}, retrying in ${Math.round(wait)}ms`, {
                        error: err.message,
                    });
                    await new Promise((r) => setTimeout(r, wait));
                    continue;
                }
                throw err;
            }
        }
    }
    return results;
}
