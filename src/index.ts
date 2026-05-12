import { Connection, Keypair } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import { IDL, Zephyr } from "@zephyr/program";
import dotenv from "dotenv";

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


dotenv.config();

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
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const response = await fetch(`${url}/health`);
      if (response.ok) return true;
    } catch (err) {
      // ignore
    }
    logger.info(`Waiting for backend at ${url}... (attempt ${i + 1}/${maxAttempts})`);
    await new Promise((resolve) => setTimeout(resolve, 2000));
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
