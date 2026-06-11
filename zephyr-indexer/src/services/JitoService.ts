// zephyr-indexer/src/services/JitoService.ts

import {
  Connection,
  VersionedTransaction,
  Transaction,
  PublicKey,
} from "@solana/web3.js";
import { logger } from "@zephyr/core";
import bs58 from "bs58";

const log = logger.child({ module: "JitoService" });

/**
 * JitoService handles sending transaction bundles to the Jito Block Engine.
 * This ensures atomic execution and provides protection against front-running.
 */
class JitoService {
  private engineUrl: string;

  constructor() {
    this.engineUrl = process.env.JITO_BLOCK_ENGINE_URL || "https://mainnet.block-engine.jito.wtf/api/v1/bundles";
    log.info(`JitoService initialized with engine: ${this.engineUrl}`);
  }

  /**
   * Send a bundle of transactions to Jito.
   * @param transactions Array of signed VersionedTransactions
   */
  public async sendBundle(transactions: (VersionedTransaction | Transaction)[]): Promise<string> {
    if (transactions.length === 0) {
      throw new Error("Cannot send an empty bundle");
    }

    if (transactions.length > 5) {
      log.warn(`Bundle size (${transactions.length}) exceeds Jito limit (5). Truncating.`);
      transactions = transactions.slice(0, 5);
    }

    const encodedTransactions = transactions.map((tx) =>
      bs58.encode(tx.serialize())
    );

    const payload = {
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
        throw new Error(`Jito API error ${response.status}: ${text}`);
      }

      const result = await response.json();
      if (result.error) {
        throw new Error(`Jito RPC error: ${JSON.stringify(result.error)}`);
      }

      const bundleId = result.result;
      log.info(`✅ Jito bundle sent successfully`, { bundleId });
      return bundleId;
    } catch (error: any) {
      log.error("❌ Failed to send Jito bundle", { error: error.message });
      throw error;
    }
  }

  /**
   * Helper to get a random Jito tip account.
   */
  public getRandomTipAccount(): PublicKey {
    const tipAccounts = [
      "96gWu3bPnuJuMvBasevM2XyyidQCZhJZ2z7M6T79K66",
      "HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe",
      "Cw8CFyMvGrnC7JvSbxDIhyLcM6Lsh5A6XNo6y2KzD2sZ",
      "ADuYecEMvY499q72T9oZ2Z87zWf9TzYF2u7E6Wz1F92K",
      "Df6y8pL45R3H7qjGvWf8vV9L9S1yGfF2qL6M5e1f7S8",
      "ADa68Z1ZfS6Qy1G7zS6Qy1G7zS6Qy1G7zS6Qy1G7zS6Q",
      "D896Z1ZfS6Qy1G7zS6Qy1G7zS6Qy1G7zS6Qy1G7zS6Q",
      "3AVi9Tg9Uo68ayJjiSthEBvgeESuTndD6ZzvU9H94V2M",
    ];
    const randomAddr = tipAccounts[Math.floor(Math.random() * tipAccounts.length)];
    return new PublicKey(randomAddr);
  }
}

export const jitoService = new JitoService();
