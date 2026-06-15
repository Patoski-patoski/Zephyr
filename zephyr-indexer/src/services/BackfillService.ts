import { Connection, PublicKey, ConfirmedSignatureInfo } from "@solana/web3.js";
import { prisma } from "@zephyr/db";
import {
  logger,
  solanaService,
  fetchBatchParsedTransactions,
  fetchParsedTransaction,
  BatchNotSupportedError,
} from "@zephyr/core";
import { indexer } from "./IndexerService";

const log = logger.child({ module: "BackfillService" });

const BATCH_SIZE = 5;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * BackfillService ensures no blockchain events are missed by scanning
 * historical transaction signatures on startup and filling any gaps in the DB.
 * Uses batched RPC calls with individual fallback for RPCs that don't support batches.
 */
class BackfillService {
  private connection: Connection;
  private programId: PublicKey;
  private isRunning: boolean = false;

  constructor() {
    this.connection = solanaService.getConnection();
    this.programId = solanaService.getProgramId();
  }

  /**
   * Run a synchronization pass to find and process missed transactions.
   * @param limit Maximum number of recent signatures to scan (default 1000)
   */
  public async syncMissingHistory(limit: number = 1000) {
    if (this.isRunning) return;
    this.isRunning = true;

    log.info("📡 Starting historical backfill scan...", {
      programId: this.programId.toString(),
      limit,
    });

    try {
      const signatures = await this.connection.getSignaturesForAddress(
        this.programId,
        { limit },
        "confirmed",
      );

      if (signatures.length === 0) {
        log.info("No historical transactions found for program.");
        return;
      }

      log.info(
        `🔍 Scanning ${signatures.length} historical transactions for gaps...`,
      );

      const missedSignatures = await this.filterMissingSignatures(signatures);

      if (missedSignatures.length === 0) {
        log.info(
          "✅ No gaps found. Database is in sync with blockchain history.",
        );
        return;
      }

      log.info(
        `🚀 Found ${missedSignatures.length} missed transactions. Processing...`,
      );

      const sigs = missedSignatures.reverse().map((s) => s.signature);
      let processed = 0;

      try {
        for (let i = 0; i < sigs.length; i += BATCH_SIZE) {
          const batch = sigs.slice(i, i + BATCH_SIZE);
          log.info(
            `Fetching batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(sigs.length / BATCH_SIZE)} (${batch.length} txs)...`,
          );

          const txs = await fetchBatchParsedTransactions(
            this.connection,
            batch,
          );
          for (const tx of txs) {
            if (tx) {
              await indexer.processTransaction(tx);
              processed++;
            }
          }

          // Small delay between batches to respect rate limits
          if (i + BATCH_SIZE < sigs.length) {
            await sleep(500);
          }
        }
      } catch (err: any) {
        if (err instanceof BatchNotSupportedError) {
          log.warn(
            "RPC does not support batch requests. Falling back to individual fetches.",
            {
              total: sigs.length,
            },
          );
          for (let i = 0; i < sigs.length; i++) {
            try {
              const tx = await fetchParsedTransaction(this.connection, sigs[i]);
              if (tx) {
                await indexer.processTransaction(tx);
                processed++;
              }
            } catch (singleErr: any) {
              log.error(`Failed to fetch individual transaction ${sigs[i]}`, {
                error: singleErr.message,
              });
            }
            if ((i + 1) % 10 === 0) {
              log.info(
                `Backfill progress: ${i + 1}/${sigs.length} (${processed} processed)`,
              );
            }
          }
        } else {
          log.error("Batch fetch failed", { error: err.message });
        }
      }

      if (processed > 0) {
        log.info(
          `✅ Successfully processed ${processed}/${missedSignatures.length} missed transactions.`,
        );
      } else {
        log.warn(
          `⚠️  Processed 0 of ${missedSignatures.length} missed transactions.`,
        );
      }
    } catch (error: any) {
      log.error("❌ Backfill scan failed", { error: error.message });
    } finally {
      this.isRunning = false;
    }
  }
  /**
   * Start a recurring background sync to catch events that might be dropped
   * by the WebSocket even while the server is running.
   */
  public startPeriodicSync(intervalMs: number = 5 * 60 * 1000) {
    log.info(
      `🕒 Periodic backfill safety net started (every ${intervalMs / 60000} minutes)`,
    );

    setInterval(async () => {
      // For periodic sync, we only need to scan a small window (e.g., last 200 signatures)
      await this.syncMissingHistory(200);
    }, intervalMs);
  }

  /**
 * Compares a list of signatures from the blockchain against the database.
...
   * Returns only those that do not exist in the VaultEvent table.
   */
  private async filterMissingSignatures(
    signatures: ConfirmedSignatureInfo[],
  ): Promise<ConfirmedSignatureInfo[]> {
    const sigStrings = signatures.map((s) => s.signature);

    // Batch check existence in DB to be efficient
    const existingEvents = await prisma.vaultEvent.findMany({
      where: {
        signature: { in: sigStrings },
      },
      select: { signature: true },
    });

    const existingSet = new Set(
      existingEvents.map((e) => e.signature).filter(Boolean),
    );

    return signatures.filter((s) => !existingSet.has(s.signature));
  }
}

export const backfillService = new BackfillService();
