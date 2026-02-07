import {
  Connection,
  PublicKey,
  ParsedTransactionWithMeta,
} from "@solana/web3.js";
import { masterVaultRepository } from "./repository/MasterVaultRepository";
import { copierVaultRepository } from "./repository/CopierVaultRepository";
import { masterVaultService } from "./MasterVaultService";
import { copierVaultService } from "./CopierVaultService";
import { VaultEventType, VaultEvent } from "./EventListenerService"; // Added VaultEvent import

import EventListenerService from "./EventListenerService";
import solanaService from "./SolanaService";
import logger from "../config/logger";
import { Program, AnchorProvider, Wallet, Idl } from "@coral-xyz/anchor"; // Added Idl import
import IDL_JSON from "../idl/solana_program.json"; // Import the JSON directly
import { Zephyr } from "../target/types/zephyr"; // Assuming Zephyr type is generated here
import { Buffer } from "buffer"; // Added Buffer import

const log = logger.child({ module: "IndexerService" });

class SolanaIndexer {
  private eventListener: EventListenerService;
  private connection: Connection;
  private programId: PublicKey;
  private isRunning: boolean = false;
  private anchorProgram: Program<Zephyr>;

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
    this.anchorProgram = new Program<Zephyr>(IDL_JSON as Idl, provider);

    // this.anchorProgram = new Program<Zephyr>(IDL_JSON as any, this.programId, provider);
  }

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

      // --- Event Parsing from Logs ---
      if (tx.meta && tx.meta.logMessages) {
        for (const logMessage of tx.meta.logMessages) {
          // Anchor event logs start with "Program log: "
          if (logMessage.startsWith("Program data: ")) {
            const eventDataB64 = logMessage.substring("Program data: ".length);
            try {
              // Decode the base64 encoded event data
              const eventDataBuffer = Buffer.from(eventDataB64, "base64");

              const event =
                this.anchorProgram.coder.events.decode(eventDataBuffer);

              if (event) {
                log.info("🎯 Event decoded", {
                  eventName: event.name,
                  data: event.data,
                });

                // Handle TradeExecuted Event
                if (event.name === "TradeExecutedEvent") {
                  const tradeExecutedEventData = event.data as any; // Cast to any for now to access properties

                  const vaultEvent: VaultEvent = {
                    type: VaultEventType.TRADE_EXECUTED,
                    vaultAddress: tradeExecutedEventData.masterVault.toBase58(),
                    timestamp: new Date(
                      tradeExecutedEventData.timestamp.toNumber() * 1000,
                    ), // Convert from Solana timestamp (s) to JS Date (ms)
                    signature: tx.transaction.signatures[0],
                    data: {
                      masterVault:
                        tradeExecutedEventData.masterVault.toBase58(),
                      masterWallet:
                        tradeExecutedEventData.masterWallet.toBase58(),
                      tokenIn: tradeExecutedEventData.tokenIn.toBase58(),
                      tokenOut: tradeExecutedEventData.tokenOut.toBase58(),
                      amountIn: tradeExecutedEventData.amountIn.toString(), // Convert BN to string
                      minAmountOut:
                        tradeExecutedEventData.minAmountOut.toString(), // Convert BN to string
                    },
                  };
                  await this.eventListener.handleTradeExecuted(vaultEvent);
                }
                // TODO: Implement logic to infer other VaultEventTypes (VAULT_CREATED, DEPOSIT, WITHDRAWAL, PAUSED, RESUMED)
                // These might require decoding instruction data or comparing pre/post-account states.
                // Example placeholder for other event types:
                // if (event.name === "VaultCreatedEvent") { /* ... */ }
                // else if (event.name === "DepositEvent") { /* ... */ }
                else if (event.name === "VaultcreatedEvent") {
                  const VaultcreatedEventData = event.data as any;

                  // Determine vault type from the event data structure
                  let vaultType: "master" | "copier" = "master";
                  let vaultAddress: string;

                  // Check which field exists in the event to determine type
                  if ("copierVault" in VaultcreatedEventData) {
                    vaultType = "copier";
                    vaultAddress = VaultcreatedEventData.copierVault.toBase58();
                  } else if ("masterVault" in VaultcreatedEventData) {
                    vaultType = "master";
                    vaultAddress = VaultcreatedEventData.masterVault.toBase58();
                  } else {
                    log.warn(
                      "cannot determine vault type from vaultcreatedEvent",
                      { eventData: VaultcreatedEventData },
                    );
                    continue;
                  }
                  const vaultEvent: VaultEvent = {
                    type: VaultEventType.VAULT_CREATED,
                    vaultAddress: new PublicKey(vaultAddress),
                    timestamp: new Date(
                      VaultcreatedEventData.timestamp?.toNumber() * 1000 ||
                        Date.now(),
                    ),
                    signature: tx.transaction.signatures[0],
                    data: {
                      vaultType: vaultType,
                      owner:
                        vaultType === "master"
                          ? VaultcreatedEventData.masterWallet?.toBase58()
                          : VaultcreatedEventData.copierVault?.toBase58(),
                      ...VaultcreatedEventData,
                    },
                  };

                  log.info("🎉 VaultCreatedEvent detected!", {
                    vaultType,
                    vaultAddress,
                    signature: tx.transaction.signatures[0],
                  });
                  await this.eventListener.handleVaultCreated(vaultEvent);
                }

                // Handle DepositEvent
                else if (event.name === "DepositEvent") {
                  const depositEventData = event.data as any;

                  const vaultEvent: VaultEvent = {
                    type: VaultEventType.DEPOSIT,
                    vaultAddress: depositEventData.vault.toBase58(),
                    timestamp: new Date(
                      depositEventData.timestamp?.toNumber() * 1000 ||
                        Date.now(),
                    ),
                    signature: tx.transaction.signatures[0],
                    data: {
                      depositor: depositEventData.depositor?.toBase58(),
                      amount: depositEventData.amount?.toString(),
                      newBalance: depositEventData.newBalance?.toString(),
                    },
                  };
                  await this.eventListener.handleDeposit(vaultEvent);
                }

                // Handle WithdrawalEvent
                else if (event.name === "WithdrawalEvent") {
                  const withdrawalEventData = event.data as any;

                  const vaultEvent: VaultEvent = {
                    type: VaultEventType.WITHDRAWAL,
                    vaultAddress: withdrawalEventData.vault.toBase58(),
                    timestamp: new Date(
                      withdrawalEventData.timestamp?.toNumber() * 1000 ||
                        Date.now(),
                    ),
                    signature: tx.transaction.signatures[0],
                    data: {
                      withdrawer: withdrawalEventData.withdrawer?.toBase58(),
                      amount: withdrawalEventData.amount?.toString(),
                    },
                  };

                  await this.eventListener.handleWithdrawal(vaultEvent);
                }
                // Handle VaultPausedEvent
                else if (event.name === "VaultPausedEvent") {
                  const pausedEventData = event.data as any;

                  const vaultEvent: VaultEvent = {
                    type: VaultEventType.VAULT_PAUSED,
                    vaultAddress: pausedEventData.vault.toBase58(),
                    timestamp: new Date(
                      pausedEventData.timestamp?.toNumber() * 1000 ||
                        Date.now(),
                    ),
                    signature: tx.transaction.signatures[0],
                    data: {
                      pausedBy: pausedEventData.pausedBy?.toBase58(),
                    },
                  };
                  await this.eventListener.handleEvent(vaultEvent);
                }

                // Handle VaultResumedEvent
                else if (event.name === "VaultResumedEvent") {
                  const resumedEventData = event.data as any;

                  const vaultEvent: VaultEvent = {
                    type: VaultEventType.VAULT_RESUMED,
                    vaultAddress: resumedEventData.vault.toBase58(),
                    timestamp: new Date(
                      resumedEventData.timestamp?.toNumber() * 1000 ||
                        Date.now(),
                    ),
                    signature: tx.transaction.signatures[0],
                    data: {
                      resumedBy: resumedEventData.resumedBy?.toBase58(),
                    },
                  };
                  await this.eventListener.handleEvent(vaultEvent);
                }
              }
            } catch (e) {
              // Log parsing errors at debug level - not all "Program data:" logs are events
              log.debug("Failed to parse log message as Anchor event", { 
                logMessage: logMessage.substring(0, 100), // Only log first 100 chars
                err: (e as Error).message 
              });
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
   */
  async syncVault(vaultAddress: string) {
    log.info("Syncing vault", { vaultAddress });
    try {
      const accountInfo = await solanaService.getVaultAccount(vaultAddress);
      if (!accountInfo) {
        log.warn("Vault account not found on-chain during sync.", {
          vaultAddress,
        });
        // Optionally mark as inactive in both tables if not found
        return;
      }

      // Determine vault type based on on-chain data structure.
      // This assumes master and copier vaults have a distinguishing feature,
      // e.g., the presence of a `copier` field vs a `master` field.
      if (Reflect.has(accountInfo, "master")) {
        log.info("Vault identified as Master Execution Vault. Syncing...", { vaultAddress} );
        await masterVaultService.syncMasterVaultFromChain(vaultAddress);
      } else if (Reflect.has(accountInfo, "copier")) {
        log.info("Vault identified as Copier Vault. Syncing...", {vaultAddress} );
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
      log.error("❌ A critical error occurred during syncAllVaults.", {
        err: error,
      });
    }
  }
}

export const indexer = new SolanaIndexer();
