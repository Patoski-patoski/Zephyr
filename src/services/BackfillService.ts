import { Connection, PublicKey, ConfirmedSignatureInfo } from "@solana/web3.js";
import { prisma } from "@zephyr/db";
import { logger, solanaService } from "@zephyr/core";
import { transactionIngestionQueue } from "./TransactionIngestionQueue";

const log = logger.child({ module: "BackfillService" });

/**
 * BackfillService ensures no blockchain events are missed by scanning 
 * historical transaction signatures on startup and filling any gaps in the DB.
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
   * Run a synchronization pass to find and queue missed transactions.
   * @param limit Maximum number of recent signatures to scan (default 1000)
   */
  public async syncMissingHistory(limit: number = 1000) {
    if (this.isRunning) return;
    this.isRunning = true;

    log.info("📡 Starting historical backfill scan...", { 
      programId: this.programId.toString(),
      limit 
    });

    try {
      // 1. Fetch recent signatures for the program from the blockchain
      const signatures = await this.connection.getSignaturesForAddress(
        this.programId,
        { limit },
        "confirmed"
      );

      if (signatures.length === 0) {
        log.info("No historical transactions found for program.");
        return;
      }

      log.info(`🔍 Scanning ${signatures.length} historical transactions for gaps...`);

      // 2. Identify which signatures are missing from our VaultEvent table
      const missedSignatures = await this.filterMissingSignatures(signatures);

      if (missedSignatures.length === 0) {
        log.info("✅ No gaps found. Database is in sync with blockchain history.");
        return;
      }

      log.info(`🚀 Found ${missedSignatures.length} missed transactions. Queueing for ingestion...`);

      // 3. Queue missed signatures for ingestion
      // We process them in reverse (oldest first) to maintain approximate chronological order
      for (const sigInfo of missedSignatures.reverse()) {
        await transactionIngestionQueue.addJob({
          signature: sigInfo.signature,
          slot: sigInfo.slot
        });
        // Small delay to prevent sudden burst
        await new Promise(resolve => setTimeout(resolve, 10));
      }

      log.info(`✅ Successfully queued ${missedSignatures.length} missed transactions for recovery.`);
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
  log.info(`🕒 Periodic backfill safety net started (every ${intervalMs / 60000} minutes)`);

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
  private async filterMissingSignatures(signatures: ConfirmedSignatureInfo[]): Promise<ConfirmedSignatureInfo[]> {
    const sigStrings = signatures.map(s => s.signature);

    // Batch check existence in DB to be efficient
    const existingEvents = await prisma.vaultEvent.findMany({
      where: {
        signature: { in: sigStrings }
      },
      select: { signature: true }
    });

    const existingSet = new Set(existingEvents.map(e => e.signature).filter(Boolean));
    
    return signatures.filter(s => !existingSet.has(s.signature));
  }
}

export const backfillService = new BackfillService();
