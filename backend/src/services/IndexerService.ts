import {
  Connection,
  PublicKey,
  ParsedTransactionWithMeta,
} from "@solana/web3.js";
import solanaService from "./SolanaService";
import vaultService from "./Vaultservice";
// import { syncVaultFromChain } from "./Vaultservice";
import { prisma } from "../database/client";

import logger from '../config/logger';
const log = logger.child({ module: 'IndexerService' });

class SolanaIndexer {
  private connection: Connection;
  private programId: PublicKey;
  private isRunning: boolean = false;
  private lastProcessedSlot: number = 0;

  constructor() {
    this.connection = solanaService.getConnection();
    this.programId = solanaService.getProgramId();
  }

  /**
   * Start monitoring blockchain for vault-related transactions.
   */
  public async start() {
    if (this.isRunning) {
      log.info("Indexer already running");
      return;
    }

    this.isRunning = true;
    log.info('Starting blockchain indexer');
    log.info('Monitoring program', this.programId.toString());

    // subscribe to logs for our programs
    this.connection.onLogs(
      this.programId,
      async (logs, context) => {
        await this.processLogs(logs, context);
      },
      "confirmed",
    );

    console.log("✅ Indexer started successfully");
  }

  /**
   * stop the indexer
   */
  public stop() {
    this.isRunning = false;
    console.log("🛑 Indexer stopped");
  }

  /**
   * Process transaction logs
   */
  private async processLogs(logs: any, context: any) {
    try {
      const signature = logs.signature;

      console.log(`📝 Processing transaction: ${signature}`);

      // Fetch full transaction details
      const tx = await this.connection.getParsedTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });

      if (!tx) {
        console.warn(`⚠️ Transaction not found`);
        return;
      }

      // Process transaction
      await this.processTransaction(tx, signature);
    } catch (error) {
      console.error(
        `❌ Error processing transaction: ${(error as Error).message}`,
      );
    }
  }

  /**
   * process a transaction and extract vault events
   */
  private async processTransaction(
    tx: ParsedTransactionWithMeta,
    signature: string,
  ) {
    try {
      // Get account keys involved in the transaction
      const accountKeys = tx.transaction.message.accountKeys;

      // Find vault accounts (PDAs created by our program)
      const vaultaccounts: PublicKey[] = [];

      for (const account of accountKeys) {
        const pubkey = "pubkey" in account ? account.pubkey : account;
        // check if this account is owned by our progra,
        const accountInfo = await this.connection.getAccountInfo(pubkey);
        if (accountInfo && accountInfo.owner.equals(this.programId)) {
          // check if it's a vault account
          const vaultAccount = await solanaService.getVaultAccount(pubkey.toString());
          if (vaultAccount) {
            vaultaccounts.push(pubkey);
          }
        }
        // process each vault account
        for (const vaultPubkey of vaultaccounts) {
          await this.handleVaultEvent(vaultPubkey.toString(), signature, tx);
        }
      }
    } catch (error) {
      console.error(
        "❌ Error processing transaction:",
        (error as Error).message,
      );
    }
  }

  /**
   * Handle vault update (creation, deposit, withdrawal, trade)
   */
  private async handleVaultEvent(
    vaultAddress: string,
    signature: string,
    tx: ParsedTransactionWithMeta,
  ) {
    try {
      console.log(`🏦 Vault update detected: ${vaultAddress}`);

      // sync vault from blockchain
      const vault = await vaultService.syncVaultFromChain(vaultAddress);

      // detect event type from logs
      const eventType = this.detectEventType(tx);

      console.log(`📊 Event type: ${eventType}`);

      // store event in database (optional - for audit/history)
      // you could create an event table to track all vault events

      // emit event for real-time updates (websocket - to be added later)
      this.emitEvent({
        type: eventType,
        vaultAddress,
        signature,
        timestamp: new Date(),
        vault,
      });
    } catch (error) {
      console.error(
        `❌ Error handling vault update for ${vaultAddress}:`,
        (error as Error).message,
      );
    }
  }

  /**
   * Detect event types from transaction logs
   */
  private detectEventType(tx: ParsedTransactionWithMeta): string {
    const logs = tx.meta?.logMessages || [];

    // check instruction discriminators or log messages
    for (const log of logs) {
      if (log.includes("initialize_vault") || log.includes("InitializeVault")) {
        return "VAULT_CREATED";
      }
      if (log.includes("deposit") || log.includes("Deposit")) {
        return "DEPOSIT";
      }
      if (log.includes("withdraw") || log.includes("Withdraw")) {
        return "WITHDRAWAL";
      }
      if (log.includes("execute_trade") || log.includes("ExecuteTrade")) {
        return "TRADE_EXECUTED";
      }
    }
    return "UNKNOWN";
  }

  /**
   * Emit event (can be used for Websocket later)
   */
  private emitEvent(event: any) {
    console.log(`Event emitted: ${event.type}`);
    // Later sent via websocket to connected clients
  }

  /**
   * Maulally sync a specific vault
   */
  async syncVault(vaultAddress: string) {
    try {
      console.log(`Manually syncing vault: ${vaultAddress}`);
      const vault = await vaultService.syncVaultFromChain(vaultAddress);
      console.log("Vault synced successfully");
      return vault;
    } catch (error) {
      console.error(`Error syncing vault:`, error);
      throw error;
    }
  }

  /**
   * Sync all know vaults from database
   */
  async syncAllVaults() {
    try {
      console.log("Syncing all vaults...");

      const vaults = await prisma.vault.findMany({
        select: { vaultAddress: true },
      });

      console.log(`Found ${vaults.length} vaults to sync`);

      for (const vault of vaults) {
        try {
          await this.syncVault(vault.vaultAddress);
        } catch (error) {
          console.error(`Failed to sync vault ${vault.vaultAddress}:`, error);
        }
      }
      console.log("✅ All vaults synced");
    } catch (error) {
      console.error("❌ Error syncing all vaults:", error);
    }
  }
}

// Export singleton instance
export const indexer = new SolanaIndexer();
