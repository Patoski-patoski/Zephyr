import dotenv from "dotenv";
dotenv.config();

import { EventEmitter } from "events";
const originalEmit = EventEmitter.prototype.emit;
EventEmitter.prototype.emit = function (eventName: string | symbol, ...args: any[]) {
  if (eventName === "error" && args[0] && args[0].code === "ECONNRESET") {
    console.error("🕵️ ECONNRESET emitted by:", this.constructor.name);
    console.error(args[0].stack);
  }
  return originalEmit.apply(this, [eventName, ...args]);
};

import { Connection, Keypair } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import { IDL, Zephyr } from "@zephyr/program";

import { indexer } from "./services/IndexerService";
import { initializeObserverPatternIndexer } from "./services/ObserverPatternIndexer";
import { pricePollerService } from "./services/PricePollerService";
import { candleCleanupService } from "./services/CandleCleanupService";
import { mirrorTradeQueue } from "./services/MirrorTradeQueue";
import { transactionIngestionQueue } from "./services/TransactionIngestionQueue";
import { eventProcessingQueue } from "./services/EventProcessingQueue";
import { backfillService } from "./services/BackfillService";
import { startHealthCheckServer } from "./health";
import { logger } from "@zephyr/core";

// --- GLOBAL ERROR HANDLING ---
// Capture unhandled rejections and log them with context to help debug ECONNRESET
process.on("unhandledRejection", (reason: any) => {
  const msg = reason?.message || String(reason);
  const stack = reason?.stack || "";
  
  if (msg.includes("ECONNRESET")) {
    logger.error("🌐 Connection Reset (unhandledRejection)", {
      message: msg,
      code: reason?.code,
      syscall: reason?.syscall,
      stack: stack.split("\n").slice(0, 3).join("\n"), // Keep it concise
    });
  } else {
    logger.error("Unhandled Rejection", { error: msg, stack });
  }
});

process.on("uncaughtException", (err) => {
  logger.error("💥 Uncaught Exception", {
    message: err.message,
    stack: err.stack,
  });
  // Give logger time to flush before exiting
  setTimeout(() => process.exit(1), 1000);
});

function initializeAnchorProgram(): Program<Zephyr> {
  const rpcUrl = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
  const connection = new Connection(rpcUrl, "confirmed");
  const dummyKeyPair = Keypair.generate();
  const wallet = {
    publicKey: dummyKeyPair.publicKey,
    signAllTransactions: async (txs: any) => txs,
    signTransaction: async (tx: any) => tx,
  };
  const provider = new AnchorProvider(
    connection,
    wallet as Wallet,
    AnchorProvider.defaultOptions(),
  );
  return new Program<Zephyr>(IDL as any, provider);
}

async function waitForBackend(url: string, maxAttempts = 10): Promise<boolean> {
  // Normalize localhost to 127.0.0.1 for Node fetch to avoid IPv6 resets
  const normalizedUrl = url.replace("localhost", "127.0.0.1");
  
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const response = await fetch(`${normalizedUrl}/health`);
      if (response.ok) return true;
    } catch (err: any) {
      if (err.message.includes("ECONNRESET")) {
        logger.debug("Backend not ready (ECONNRESET)... retrying");
      }
    }
    logger.info(`Waiting for backend at ${normalizedUrl}... (attempt ${i + 1}/${maxAttempts})`);
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  return false;
}

async function start() {
  logger.info("🔍 Starting Zephyr Indexer...");

  await indexer.start();

  const backendUrl = process.env.BACKEND_INTERNAL_URL || "http://localhost:3002";
  await waitForBackend(backendUrl);

  try {
    await indexer.syncAllVaults();
  } catch (err) {
    logger.error("Initial vault sync failed, continuing", err);
  }

  // Trigger historical backfill to recover missed events (including those missed by previous bugs)
  try {
    await backfillService.syncMissingHistory(1000);
    // Start the periodic background safety net
    backfillService.startPeriodicSync();
  } catch (err) {
    logger.error("Backfill service failed during startup", err);
  }

  let observerIndexer: ReturnType<typeof initializeObserverPatternIndexer> | null = null;
  try {
    observerIndexer = initializeObserverPatternIndexer();
    await observerIndexer.start();
  } catch (err: any) {
    logger.error(
      "ObserverPatternIndexer failed to start — copy trading will be unavailable. " +
        "Ensure EXECUTOR_PRIVATE_KEY is set in .env.",
      { error: err.message },
    );
  }

  const program = initializeAnchorProgram();
  
  // Start Health Check Server
  const healthServer = startHealthCheckServer();

  // Log program info
  logger.info("📋 IDL Information", { 
    programId: program.programId.toString(),
    hasCoder: !!program.coder,
    hasEvents: !!program.coder?.events,
  });

  logger.info("✅ Zephyr Indexer fully started");
  logger.info("🎯 Listening for events on program: " + (program.programId?.toString() || "unknown"));

  // Start price poller for chart candles
  try {
    pricePollerService.start();
    logger.info("📊 Price poller started - will populate chart candles");
  } catch (err) {
    logger.error("Failed to start price poller", err);
  }

  // Start database cleanup service
  try {
    candleCleanupService.start();
  } catch (err) {
    logger.error("Failed to start candle cleanup service", err);
  }

  process.on("SIGINT", async () => {
    logger.info("Shutting down indexer...");
    healthServer.close();
    indexer.stop();
    pricePollerService.stop();
    candleCleanupService.stop();
    await mirrorTradeQueue.stop();
    await transactionIngestionQueue.stop();
    await eventProcessingQueue.stop();
    if (observerIndexer) await observerIndexer.stop();
    process.exit(0);
  });

  process.on("SIGTERM", async () => {
    healthServer.close();
    indexer.stop();
    pricePollerService.stop();
    candleCleanupService.stop();
    await mirrorTradeQueue.stop();
    await transactionIngestionQueue.stop();
    await eventProcessingQueue.stop();
    if (observerIndexer) await observerIndexer.stop();
    process.exit(0);
  });
}

start().catch((err) => {
  logger.error("Fatal indexer startup error", err);
  process.exit(1);
});
