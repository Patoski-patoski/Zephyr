// zephyr-indexer/src/services/JitoService.ts

import { VersionedTransaction, Transaction, PublicKey } from "@solana/web3.js";
import { logger } from "@zephyr/core";
import bs58 from "bs58";

const log = logger.child({ module: "JitoService" });

// ─── STATIC TYPES FOR JITO JSON-RPC ──────────────────────────────────────────

interface JitoBundleRequest {
  jsonrpc: "2.0";
  id: number;
  method: "sendBundle";
  params: [string[]];
}

interface JitoRpcSuccessResponse {
  jsonrpc: "2.0";
  id: number;
  result: string; // Returns the bundle ID (SHA256 hash of transactions signatures)
  error?: never;
}

interface JitoRpcErrorResponse {
  jsonrpc: "2.0";
  id: number;
  error: {
    code: number;
    message: string;
    data?: unknown;
  };
  result?: never;
}

type JitoRpcResponse = JitoRpcSuccessResponse | JitoRpcErrorResponse;

// ─── SERVICE IMPLEMENTATION ──────────────────────────────────────────────────

/**
 * JitoService handles sending transaction bundles to the Jito Block Engine.
 * This ensures atomic execution and provides protection against front-running.
 */
class JitoService {
  private readonly engineUrl: string;

  // Statically define hardcoded Jito tip accounts as read-only strings
  private readonly tipAccounts: readonly string[] = [
    "96gWu3bPnuJuMvBasevM2XyyidQCZhJZ2z7M6T79K66",
    "HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe",
    "Cw8CFyMvGrnC7JvSbxDIhyLcM6Lsh5A6XNo6y2KzD2sZ",
    "ADuYecEMvY499q72T9oZ2Z87zWf9TzYF2u7E6Wz1F92K",
    "Df6y8pL45R3H7qjGvWf8vV9L9S1yGfF2qL6M5e1f7S8",
    "ADa68zstRtXy9SeZqb9qS95KzV9G6qZ392X2u2Kz6M",
    "D896CcYthScyuYf9zX9y8K5Y8X6y9Z9zY6y8K5Y8X6y",
    "3AVi9Tg9Uo68ayJjiSthEBvgeESuTndD6ZzvU9H94V2M",
  ];

  constructor() {
    this.engineUrl =
      process.env.JITO_BLOCK_ENGINE_URL ||
      "https://mainnet.block-engine.jito.wtf/api/v1/bundles";
    log.info(`JitoService initialized with engine: ${this.engineUrl}`);
  }

  /**
   * Send a bundle of transactions to Jito.
   * @param transactions Array of signed VersionedTransactions or legacy Transactions
   * @returns Promise resolving to the bundle ID string
   */
  public async sendBundle(
    transactions: (VersionedTransaction | Transaction)[],
  ): Promise<string> {
    if (transactions.length === 0) {
      throw new Error("Cannot send an empty bundle");
    }

    let targetTransactions = transactions;
    if (targetTransactions.length > 5) {
      log.warn(
        `Bundle size (${targetTransactions.length}) exceeds Jito limit (5). Truncating.`,
      );
      targetTransactions = targetTransactions.slice(0, 5);
    }

    const encodedTransactions: string[] = targetTransactions.map((tx) =>
      bs58.encode(tx.serialize()),
    );

    const payload: JitoBundleRequest = {
      jsonrpc: "2.0",
      id: 1,
      method: "sendBundle",
      params: [encodedTransactions],
    };

    try {
      const response = await fetch(this.engineUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Jito API HTTP error ${response.status}: ${text}`);
      }

      // Enforce our typed response interface
      const data = (await response.json()) as JitoRpcResponse;

      if (data.error) {
        throw new Error(
          `Jito RPC error ${data.error.code}: ${data.error.message}`,
        );
      }

      const bundleId = data.result;
      log.info(`✅ Jito bundle sent successfully`, { bundleId });
      return bundleId;
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      log.error("❌ Failed to send Jito bundle", { error: errorMessage });
      throw error;
    }
  }

  /**
   * Helper to get a random Jito tip account.
   */
  public getRandomTipAccount(): PublicKey {
    const randomAddr =
      this.tipAccounts[Math.floor(Math.random() * this.tipAccounts.length)];
    return new PublicKey(randomAddr);
  }
}

export const jitoService = new JitoService();
