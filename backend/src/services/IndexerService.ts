import {
  Connection,
  PublicKey,
  ParsedTransactionWithMeta,
} from "@solana/web3.js";
import { masterVaultRepository } from "./repository/MasterVaultRepository";
import { copierVaultRepository } from "./repository/CopierVaultRepository";
import { masterVaultService } from "./MasterVaultService";
import { copierVaultService } from "./CopierVaultService";
import { VaultEventType } from "./EventListenerService";
import EventListenerService from "./EventListenerService";
import solanaService from "./SolanaService";
import logger from "../config/logger";
import { th } from "zod/v4/locales";

const log = logger.child({ module: "IndexerService" });

class SolanaIndexer {
  private eventListener: EventListenerService;
  private connection: Connection;
  private programId: PublicKey;
  private isRunning: boolean = false;

  constructor() {
    this.connection = solanaService.getConnection();
    this.programId = solanaService.getProgramId();
    this.eventListener = new EventListenerService(this.connection, this.programId);
  }

  public async start() {
    if (this.isRunning) {
      log.info("Indexer already running");
      return;
    }
    this.isRunning = true;
    log.info("Starting blockchain indexer and subscribing to logs", { programId: this.programId.toString() });

    this.connection.onLogs(
      this.programId,
      (logs, context) => this.processLogs(logs, context),
      "confirmed"
    );
    log.info("✅ Indexer started successfully");
  }

  public stop() {
    this.isRunning = false;
    log.info("🛑 Indexer stopped");
  }

  private async processLogs(logs: any, context: any) {
    try {
      const signature = logs.signature;
      log.info("Processing transaction", { signature });

      const tx = await this.connection.getParsedTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });

      if (!tx) {
        log.warn("Transaction not found", { signature });
        return;
      }
      await this.processTransaction(tx);
    } catch (error) {
      log.error("Error processing transaction logs", { err: error });
    }
  }

  private async processTransaction(tx: ParsedTransactionWithMeta) {
    try {
      const accountKeys = tx.transaction.message.accountKeys.map((acc) =>
        "pubkey" in acc ? acc.pubkey : acc
      );

      for (const pubkey of accountKeys) {
        const accountInfo = await this.connection.getAccountInfo(pubkey);
        if (accountInfo && accountInfo.owner.equals(this.programId)) {
          // This account is owned by our program, so it's potentially a vault.
          // The syncVault method will determine the type and handle it.
          await this.syncVault(pubkey.toString());
        }
      }
      // await this.eventListener.handleEvent({
      //   type: VaultEventType.DEPOSIT, // or vault created, e.t.c
      //   vaultAddress: pubkey.toString(),
      //   timestamp: new Date(),
      //   signature: tx.transaction.signatures[0],
      //   data: {
      //     amount: extractedAmount,
      //     newBalance: vaultAccount.balance
      //   }
      // });
    } catch (error) {
      log.error("Error processing transaction accounts", { err: error });
    }
  }

  /**
   * Sync a specific vault by its address. It will determine if it's a master
   * or copier vault and delegate to the appropriate service.
   */
  async syncVault(vaultAddress: string) {
    log.info("Syncing vault", { vaultAddress });
    try {
      const accountInfo = await solanaService.getVaultAccount(vaultAddress);
      if (!accountInfo) {
        log.warn("Vault account not found on-chain during sync.", { vaultAddress });
        // Optionally mark as inactive in both tables if not found
        return;
      }

      // Determine vault type based on on-chain data structure.
      // This assumes master and copier vaults have a distinguishing feature,
      // e.g., the presence of a `copier` field vs a `master` field.
      if (Reflect.has(accountInfo, "master")) {
        log.info("Vault identified as Master Execution Vault. Syncing...", { vaultAddress });
        await masterVaultService.syncMasterVaultFromChain(vaultAddress);
      } else if (Reflect.has(accountInfo, "copier")) {
        log.info("Vault identified as Copier Vault. Syncing...", { vaultAddress });
        await copierVaultService.syncCopierVaultFromChain(vaultAddress);
      } else {
        log.warn("Could not determine vault type for account.", { vaultAddress });
      }
    } catch (error) {
      log.error("Error syncing vault", { err: error, vaultAddress });
      throw error;
    }
  }

  /**
   * Sync all known vaults from the database with their on-chain state.
   */
  async syncAllVaults() {
    try {
      log.info("Syncing all known vaults from the database...");

      const masterVaults = await masterVaultRepository.getAllMasterVaults();
      const copierVaults = await copierVaultRepository.getAllCopierVaults();
      const allVaultPdas = [
        ...masterVaults.map((v) => v.vaultPda),
        ...copierVaults.map((v) => v.vaultPda),
      ];

      log.info(`Found ${allVaultPdas.length} total vaults to sync.`);

      for (const pda of allVaultPdas) {
        try {
          await this.syncVault(pda);
        } catch (error) {
          log.error(`Failed to sync vault`, { err: error, vaultPda: pda });
        }
      }
      log.info("✅ All vaults synced.");
    } catch (error) {
      log.error("❌ A critical error occurred during syncAllVaults.", { err: error });
    }
  }
}

export const indexer = new SolanaIndexer();
