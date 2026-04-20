import {
  Connection,
  PublicKey,
  ParsedTransactionWithMeta,
} from "@solana/web3.js";


import EventListenerService from "./EventListenerService";
import { solanaService } from "@zephyr/core";
import { logger } from "@zephyr/core";
import { prisma } from "@zephyr/db";

import { Program, AnchorProvider, Wallet, Idl } from "@coral-xyz/anchor"; // Added Idl import
import { IDL, Zephyr } from "@zephyr/program";
// import IDL_JSON from "../target/idl/zephyr.json"; // Import the JSON directly
// import { Zephyr } from "../target/types/zephyr"; // Assuming Zephyr type is generated here
import { Buffer } from "buffer"; // Added Buffer import
import { handleTradeExecutedEvent } from "../events/handleTradeExecutedEvent";
import { handleVaultCreatedEvent } from "../events/handleVaultCreatedEvent";
import { handleDepositEvent } from "../events/handleDepositEvent";
import { handleDepositMasterEvent } from "../events/handleDepositMasterEvent";
import { handleWithdrawalEvent } from "../events/handleWithdrawalEvent";
import { handleStatusChangedEvent } from "../events/handleStatusChangedEvents";
import { handleTradeMirroredEvent } from "../events/handleTradeMirroredEvent";
import { handleFeeCollectedEvent } from "../events/handleFeeCollectedEvent";
import { handleFeeClaimedEvent } from "../events/handleFeeClaimedEvent";

const log = logger.child({ module: "IndexerService" });
const INTERNAL_KEY = process.env.INTERNAL_API_KEY || "";
const BACKEND_URL = process.env.BACKEND_INTERNAL_URL || "http://localhost:3002";

/**
 * SolanaIndexer streams on-chain program activity and keeps vault data
 * in sync with the blockchain. It decodes program events,
 * routes them to domain handlers, and
 * reconciles vault state between on-chain accounts and the database.
 */
class SolanaIndexer {
  private eventListener: EventListenerService;
  private connection: Connection;
  private programId: PublicKey;
  private isRunning: boolean = false;
  private anchorProgram: Program<Zephyr>;

  /**
   * Create a new SolanaIndexer wired to the current Solana connection
   * and program. It prepares the event listener and Anchor program
   * context needed for log decoding and event handling.
   */
  constructor() {
    this.connection = solanaService.getConnection();
    this.programId = solanaService.getProgramId();
    this.eventListener = new EventListenerService(
      this.connection,
      this.programId,
    );

    // Create a dummy wallet for read-only operations
    const dummyWallet = {
      publicKey: new PublicKey("11111111111111111111111111111111"), // A placeholder public key
      signAllTransactions: async (txs: any) => txs,
      signTransaction: async (tx: any) => tx,
    };
    const provider = new AnchorProvider(
      this.connection,
      dummyWallet as Wallet,
      AnchorProvider.defaultOptions(),
    );
    // Temporarily cast IDL_JSON to any to bypass type inference issue with Program constructor
    this.anchorProgram = new Program<Zephyr>(IDL as Idl, provider);

    // this.anchorProgram = new Program<Zephyr>(IDL_JSON as any, this.programId, provider);
  }

  /**
   * Start the Solana indexer and subscribe to on-chain program logs.
   * This method ensures only one running instance and begins
   * streaming events for processing.
   */
  public async start() {
    if (this.isRunning) {
      log.info("Indexer already running");
      return;
    }
    this.isRunning = true;
    log.info("Starting blockchain indexer and subscribing to logs", {
      programId: this.programId.toString(),
    });

    this.connection.onLogs(
      this.programId,
      (logs, context) => this.processLogs(logs, context),
      "confirmed",
    );
    log.info("✅ Indexer started successfully");
  }

  /**
   * Stop the Solana indexer from processing further logs.
   * This prevents new events from being handled while leaving
   * existing subscriptions intact.
   */
  public stop() {
    this.isRunning = false;
    log.info("🛑 Indexer stopped");
  }

  /**
   * Process a batch of program logs for a single transaction signature.
   * It loads the associated transaction and forwards it for detailed
   * processing if found.
   */
  private async processLogs(logs: any, _context: any) {
    try {
      const { signature, logs: logMessages } = logs;
      log.debug("📥 Received logs for transaction", { signature, logCount: logMessages?.length });

      // Debug: Log all raw messages to see what's coming in
      if (logMessages) {
        for (const msg of logMessages) {
          if (msg.includes("Program data:") || msg.includes("Program log:")) {
            log.debug("🔍 Raw program message", { signature, msg: msg.substring(0, 100) });
          }
        }
      }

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

  /**
   * Inspect a confirmed transaction to sync any related vault accounts
   * and decode emitted events.
   * It walks through involved accounts and log messages to trigger
   * appropriate vault syncs and event handlers.
   */
  private async processTransaction(tx: ParsedTransactionWithMeta) {
    try {
      const accountKeys = tx.transaction.message.accountKeys.map((acc) =>
        "pubkey" in acc ? acc.pubkey : acc,
      );

      for (const pubkey of accountKeys) {
        const accountInfo = await this.connection.getAccountInfo(pubkey);
        if (accountInfo && accountInfo.owner.equals(this.programId)) {
          // This account is owned by our program, so it's potentially a vault.
          // The syncVault method will determine the type and handle it.
          await this.syncVault(pubkey.toString());
        }
      }

      // Event Parse Logs for Event
      if (tx.meta && tx.meta.logMessages) {
        log.debug("Processing log messages", { 
          signature: tx.transaction.signatures[0], 
          logCount: tx.meta.logMessages.length 
        });

        for (const logMessage of tx.meta.logMessages) {
          // Anchor event logs start with "Program data: "
          if (logMessage.startsWith("Program data: ")) {
            const eventDataB64 = logMessage.substring("Program data: ".length);
            log.debug("📡 Found event data", { 
              signature: tx.transaction.signatures[0],
              dataLength: eventDataB64.length 
            });

            try {
              // Decode the base64 encoded event data
              const eventDataBuffer = Buffer.from(eventDataB64, "base64");

              log.debug("🔓 Attempting to decode event", { 
                bufferLength: eventDataBuffer.length 
              });

              const event = this.anchorProgram.coder.events.decode(
                eventDataBuffer as any,
              );

              if (!event) {
                log.warn("⚠️ Event decode returned null", { 
                  signature: tx.transaction.signatures[0] 
                });
                continue;
              }

              log.info("🎯 Event decoded successfully", {
                eventName: event.name,
                data: JSON.stringify(event.data).substring(0, 200),
              });

              // Dispatch event to appropriate handler
              // Normalize event name to handle both PascalCase (Rust) and camelCase (Anchor serialization)
              const eventName = event.name.toLowerCase();
              
              switch (eventName) {
                case "tradeexecutedevent":
                case "jupiterswapevent":
                  await handleTradeExecutedEvent(
                    event,
                    tx,
                    this.eventListener,
                    log,
                  );
                  break;
                case "trademirroredevent":
                  await handleTradeMirroredEvent(
                    event,
                    tx,
                    this.eventListener,
                    log,
                  );
                  break;
                case "feecollectedevent":
                  await handleFeeCollectedEvent(
                    event,
                    tx,
                    this.eventListener,
                    log,
                  );
                  break;
                case "feeclaimedevent":
                  await handleFeeClaimedEvent(
                    event,
                    tx,
                    this.eventListener,
                    log,
                  );
                  break;
                case "vaultcreatedevent":
                  await handleVaultCreatedEvent(
                    event,
                    tx,
                    this.eventListener,
                    log,
                  );
                  break;
                case "depositevent":
                  await handleDepositEvent(
                    event,
                    tx,
                    this.eventListener,
                    log,
                  );
                  break;
                case "depositmasterevent":
                  await handleDepositMasterEvent(
                    event,
                    tx,
                    this.eventListener,
                    log,
                  );
                  break;
                case "withdrawalevent":
                case "with drawevent": // Handle potential spacing issues
                  await handleWithdrawalEvent(
                    event,
                    tx,
                    this.eventListener,
                    log,
                  );
                  break;
                case "statuschanged":
                case "vaultresumedevent":
                case "vaultpausedevent":
                  await handleStatusChangedEvent(
                    event,
                    tx,
                    this.eventListener,
                    log,
                  );
                  break;
                default:
                  log.warn(`Unhandled event type: ${event.name}`, {
                    eventName: event.name,
                    data: event.data,
                  });
              }
            } catch (e) {
              log.debug("Log parsing skipped", { msg: e.message });
            }
          }
        }
      }
    } catch (error) {
      log.error("Error processing transaction accounts", { err: error });
    }
  }
  /**
   * Sync a specific vault by its address. It will determine if it's a master
   * or copier vault and delegate to the appropriate service.
   *
   * This method reads the on-chain account, infers the vault type, and
   * updates the corresponding domain model.
   */

  // Replace syncVault() calls to use internal API
  async syncVault(vaultAddress: string): Promise<void> {
    try {
      const response = await fetch(
        `${BACKEND_URL}/internal/vaults/sync/${vaultAddress}`,
        {
          method: "POST",
          headers: { "x-internal-key": INTERNAL_KEY },
        },
      );
      if (!response.ok) {
        log.warn("Backend vault sync failed", {
          vaultAddress,
          status: response.status,
        });
      }
    } catch (err: any) {
      log.error("Could not reach backend for vault sync", { err: err.message });
    }
  }

  /**
   * Sync all known vaults from the database with their on-chain state.
   * This iterates over every stored vault and invokes a targeted sync
   * to reconcile any drift.
   */
  async syncAllVaults() {
    try {
      log.info("Syncing all known vaults from the database...");
      const masterVaults = await prisma.masterExecutionVault.findMany({
        select: { vaultPda: true },
      });
      const copierVaults = await prisma.copierVault.findMany({
        select: { vaultPda: true },
      });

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
    } catch (error: any) {
      log.error("❌ A critical error occurred during syncAllVaults.", {
        message: error.message,
        stack: error.stack,
        code: error.code,
        meta: error.meta,
      });
    }
  }
}

export const indexer = new SolanaIndexer();
