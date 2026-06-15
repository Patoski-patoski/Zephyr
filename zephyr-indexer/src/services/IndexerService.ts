import {
  Connection,
  PublicKey,
  ParsedTransactionWithMeta,
} from "@solana/web3.js";

import EventListenerService from "./EventListenerService";
import { solanaService } from "@zephyr/core";
import { logger } from "@zephyr/core";
import { prisma } from "@zephyr/db";

import { Program, AnchorProvider, Wallet, Idl } from "@coral-xyz/anchor";
import { IDL, Zephyr } from "@zephyr/program";
import { Buffer } from "buffer";
import { VaultEventType } from "@zephyr/db";
import { parseEventTimestamp } from "../events/eventHelpers";
import { transactionIngestionQueue } from "./TransactionIngestionQueue";
import { eventProcessingQueue } from "./EventProcessingQueue";

const log = logger.child({ module: "IndexerService" });
const INTERNAL_KEY = process.env.INTERNAL_API_KEY || "";
const BACKEND_URL = (
  process.env.BACKEND_INTERNAL_URL || "http://localhost:3002"
).replace("localhost", "127.0.0.1");

/**
 * SolanaIndexer streams on-chain program activity and keeps vault data
 * in sync with the blockchain. It decodes program events and queues them
 * for asynchronous processing.
 */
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

    const dummyWallet = {
      publicKey: new PublicKey("11111111111111111111111111111111"),
      signAllTransactions: async (txs: any) => txs,
      signTransaction: async (tx: any) => tx,
    };
    const provider = new AnchorProvider(
      this.connection,
      dummyWallet as Wallet,
      AnchorProvider.defaultOptions(),
    );
    this.anchorProgram = new Program<Zephyr>(IDL as Idl, provider);
  }

  /**
   * Start the Solana indexer and subscribe to on-chain program logs.
   * Logs are pushed to TransactionIngestionQueue for decoupled parsing.
   * Uses fire-and-forget to keep the WebSocket listener responsive.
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
      (logs, context) => {
        const { signature } = logs;
        // Fire and forget to avoid blocking the WebSocket callback
        transactionIngestionQueue
          .addJob({ signature, slot: context.slot })
          .catch((err) => {
            log.error("Failed to queue transaction logs", {
              signature,
              error: err.message,
            });
          });
      },
      "confirmed",
    );
    log.info("✅ Indexer started successfully");
  }

  public getEventListener() {
    return this.eventListener;
  }

  public stop() {
    this.isRunning = false;
    log.info("🛑 Indexer stopped");
  }

  /**
   * Inspect a confirmed transaction and decode emitted events.
   * Decoded events are queued for domain processing.
   * Account sync is handled downstream via event-driven triggers.
   */
  public async processTransaction(tx: ParsedTransactionWithMeta) {
    try {
      if (!tx.meta || !tx.meta.logMessages) return;

      // ── 1. Decode all events in the tx ────────────────────────────────────
      const decoded: Array<{ name: string; data: any }> = [];
      for (const logMessage of tx.meta.logMessages) {
        if (!logMessage.startsWith("Program data: ")) continue;
        try {
          const buf = Buffer.from(
            logMessage.substring("Program data: ".length),
            "base64",
          );
          const event = this.anchorProgram.coder.events.decode(buf as any);
          if (event) decoded.push(event);
        } catch (e) {
          log.debug("Log parsing skipped", { msg: (e as Error).message });
        }
      }

      // ── 2. Deduplicate trade events ──────────────────────────────────────
      // TradeExecutedEvent carries multi-position fields (positionId, state, size);
      // JupiterSwapEvent is a subset. When both fire in the same tx, keep only
      // the richer TradeExecutedEvent to avoid position data corruption.
      const hasTradeExecuted = decoded.some(
        (e) => e.name.toLowerCase() === "tradeexecutedevent",
      );
      const filtered = hasTradeExecuted
        ? decoded.filter((e) => e.name.toLowerCase() !== "jupiterswapevent")
        : decoded;

      // ── 3. Queue each event for processing ───────────────────────────────
      for (const event of filtered) {
        const eventName = event.name.toLowerCase();
        let type: VaultEventType | null = null;

        switch (eventName) {
          case "tradeexecutedevent":
          case "jupiterswapevent":
            type = VaultEventType.TRADE_EXECUTED;
            break;
          case "trademirroredevent":
            type = VaultEventType.TRADE_MIRRORED;
            break;
          case "feecollectedevent":
            type = VaultEventType.FEE_COLLECTED;
            break;
          case "feeclaimedevent":
            type = VaultEventType.FEE_CLAIMED;
            break;
          case "vaultcreatedevent":
            type = VaultEventType.VAULT_CREATED;
            break;
          case "depositevent":
            type = VaultEventType.DEPOSIT;
            break;
          case "depositmasterevent":
            type = VaultEventType.DEPOSIT_MASTER;
            break;
          case "withdrawalevent":
          case "with drawevent":
            type = VaultEventType.WITHDRAWAL;
            break;
          case "statuschanged":
          case "vaultresumedevent":
          case "vaultpausedevent":
            type = VaultEventType.STATUS_CHANGED;
            break;
        }

        if (!type) continue;

        // Broaden field detection to support different IDL versions.
        // For TradeMirroredEvent, we MUST prioritize the copier vault address
        // so the event is associated with the follower's history, not the master's.
        let vaultAddress =
          eventName === "trademirroredevent"
            ? (event.data.copierVault ?? event.data.copier_vault)
            : null;

        vaultAddress =
          vaultAddress ??
          event.data.masterVault ??
          event.data.vault ??
          event.data.vaultAddress ??
          event.data.master_vault ??
          event.data.vault_address;

        const addrStr =
          typeof vaultAddress === "string"
            ? vaultAddress
            : vaultAddress?.toBase58?.() || "";

        if (!addrStr) {
          log.error("❌ Failed to extract vaultAddress from event data", {
            eventName: event.name,
            data: event.data,
          });
          continue;
        }

        await eventProcessingQueue.addJob({
          type,
          vaultAddress: addrStr,
          timestamp: new Date(parseEventTimestamp(event.data.timestamp)),
          signature: tx.transaction.signatures[0],
          data: JSON.parse(
            JSON.stringify(event.data, (k, v) =>
              typeof v === "bigint" ? v.toString() : v,
            ),
          ),
        });

        log.info("📥 Event queued for processing", {
          eventName: event.name,
          type,
        });
      }
    } catch (error) {
      log.error("Error processing transaction", { err: error });
    }
  }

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
          statusText: response.statusText,
        });
      }
    } catch (err: any) {
      log.error("Could not reach backend for vault sync", {
        vaultAddress,
        error: err.message,
        code: err.code,
        syscall: err.syscall,
      });
    }
  }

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

      for (const pda of allVaultPdas) {
        try {
          await this.syncVault(pda);
          // Add a small delay between syncs to avoid slamming the backend/RPC
          await new Promise((resolve) => setTimeout(resolve, 50));
        } catch (error) {
          log.error(`Failed to sync vault`, { err: error, vaultPda: pda });
        }
      }
      log.info("✅ All vaults synced.");
    } catch (error: any) {
      log.error("❌ Critical error during syncAllVaults.", {
        message: error.message,
      });
    }
  }
}

export const indexer = new SolanaIndexer();
