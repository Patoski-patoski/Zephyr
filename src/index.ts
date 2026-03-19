import { Connection, Keypair } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import { IDL, Zephyr } from "@zephyr/program";
import dotenv from "dotenv";

import { indexer } from "./services/IndexerService";
import { initializeObserverPatternIndexer } from "./services/ObserverPatternIndexer";
import { riskService } from "./services/RiskService";
import logger from "./config/logger";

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

async function start() {
  logger.info("🔍 Starting Zephyr Indexer...");

  await indexer.start();

  try {
    await indexer.syncAllVaults();
  } catch (err) {
    logger.error("Initial vault sync failed, continuing", err);
  }

  const observerIndexer = initializeObserverPatternIndexer();
  await observerIndexer.start();

  const program = initializeAnchorProgram();
  await riskService.startRiskEventListeners(program);

  logger.info("✅ Zephyr Indexer fully started");

  process.on("SIGINT", async () => {
    logger.info("Shutting down indexer...");
    indexer.stop();
    await observerIndexer.stop();
    process.exit(0);
  });

  process.on("SIGTERM", async () => {
    indexer.stop();
    await observerIndexer.stop();
    process.exit(0);
  });
}

start().catch((err) => {
  logger.error("Fatal indexer startup error", err);
  process.exit(1);
});
