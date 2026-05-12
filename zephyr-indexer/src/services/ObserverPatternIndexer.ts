// zephyr-indexer/src/services/ObserverPatternIndexer.ts
// Observer Pattern Indexer - Handles copy trading logic

import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { Program, BN, Wallet, AnchorProvider } from "@coral-xyz/anchor";
import { Zephyr, IDL } from "@zephyr/program";
import { prisma, VaultType, TradeStatus } from "@zephyr/db";
import { solanaService } from "@zephyr/core";
import { logger } from "@zephyr/core";
import { Decimal } from "@prisma/client/runtime/client";
import bs58 from "bs58";
import { mirrorTradeQueue, MirrorTradeJobData } from "./MirrorTradeQueue";

const IDL_JSON = IDL;

const log = logger.child({ module: "ObserverPatternIndexer" });

const SLOT_GRACE_WINDOW = 50;
const SLOTS_PER_SECOND = 2.5;
const MAX_EXECUTION_TIME_MS = (SLOT_GRACE_WINDOW / SLOTS_PER_SECOND) * 1000;
const MIN_JITTER_MS = 5;
const MAX_JITTER_MS = 20;
const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 50;

/**
 * ObserverPatternIndexer handles the copy trading observer pattern.
 * Listens for TradeExecutedEvent (via Anchor's program.addEventListener)
 * and triggers mirror_trade on-chain for every active copier vault.
 *
 * Requires EXECUTOR_PRIVATE_KEY in env — if missing the indexer starts in
 * disabled mode and logs a warning rather than crashing the process.
 */
class ObserverPatternIndexer {
  private connection: Connection;
  private program: Program<Zephyr>;
  private isRunning: boolean = false;
  private executorKeypair: Keypair | null = null;
  private eventListenerId: number | null = null;
  private disabled: boolean = false;
  private currentSlot: number = 0;
  private lastSlotUpdate: number = 0;

  constructor() {
    this.connection = solanaService.getConnection();

    const privateKey = process.env.EXECUTOR_PRIVATE_KEY;
    if (!privateKey) {
      log.warn(
        "EXECUTOR_PRIVATE_KEY not set — ObserverPatternIndexer will start in disabled mode. " +
          "Copy trades will NOT be mirrored on-chain until the key is configured.",
      );
      this.disabled = true;
      // Still need a program instance for the event listener (read-only)
      const dummyKeypair = Keypair.generate();
      const wallet = new Wallet(dummyKeypair);
      const provider = new AnchorProvider(
        this.connection,
        wallet,
        AnchorProvider.defaultOptions(),
      );
      this.program = new Program<Zephyr>(IDL_JSON as any, provider);
      return;
    }

    this.executorKeypair = Keypair.fromSecretKey(bs58.decode(privateKey));
    const wallet = new Wallet(this.executorKeypair);
    const provider = new AnchorProvider(
      this.connection,
      wallet,
      AnchorProvider.defaultOptions(),
    );
    this.program = new Program<Zephyr>(IDL_JSON as any, provider);
  }

  /**
   * Start listening for TradeExecutedEvent via Anchor's event subscription.
   */
  public async start() {
    if (this.isRunning) {
      log.info("Observer Pattern Indexer already running");
      return;
    }

    this.isRunning = true;

    if (this.disabled) {
      log.warn(
        "⚠️  ObserverPatternIndexer is running in DISABLED mode — no EXECUTOR_PRIVATE_KEY. " +
          "Listening for events but will NOT submit mirror_trade transactions.",
      );
    } else {
      log.info("🔄 Starting Observer Pattern Indexer for copy trading...");
    }

    this.startSlotTracker();

    this.eventListenerId = this.program.addEventListener(
      "tradeExecutedEvent",
      async (event: any, slot: number, signature: string) => {
        try {
          await this.handleTradeExecuted(event, slot, signature);
        } catch (error: any) {
          log.error("Error handling TradeExecutedEvent in ObserverPattern", {
            error: error.message,
            signature,
          });
        }
      },
    );

    log.info("✅ Observer Pattern Indexer active — listening for TradeExecutedEvent");
  }

  /**
   * Subscribe to slot updates to keep track of current slot.
   * This helps us coordinate timing for mirror trades.
   */
  private startSlotTracker() {
    this.connection.onSlotChange((slotInfo) => {
      this.currentSlot = slotInfo.slot;
      this.lastSlotUpdate = Date.now();
    });
    log.info("📡 Slot tracker started");
  }

  /**
   * Get estimated slots remaining in grace window.
   * Uses wall-clock time to estimate slots elapsed since event was received.
   */
  private getSlotsRemainingInGraceWindow(eventReceivedAt: number): number {
    const msElapsed = Date.now() - eventReceivedAt;
    const slotsElapsed = Math.floor((msElapsed / 1000) * SLOTS_PER_SECOND);
    return Math.max(0, SLOT_GRACE_WINDOW - slotsElapsed);
  }

  /**
   * Check if we should proceed with execution based on remaining grace window.
   */
  private shouldProceedWithExecution(eventReceivedAt: number, copiersRemaining: number): boolean {
    const slotsRemaining = this.getSlotsRemainingInGraceWindow(eventReceivedAt);
    const estimatedTimePerCopier = BATCH_SIZE * (MAX_JITTER_MS + 500);
    const msRemaining = (slotsRemaining / SLOTS_PER_SECOND) * 1000;
    const estimatedTimeNeeded = copiersRemaining > BATCH_SIZE
      ? Math.ceil(copiersRemaining / BATCH_SIZE) * (BATCH_DELAY_MS + estimatedTimePerCopier)
      : copiersRemaining * (MAX_JITTER_MS + 200);

    if (slotsRemaining <= 2) {
      log.warn("⚠️ Grace window nearly expired — executing remaining copiers immediately", {
        slotsRemaining,
        msRemaining: Math.round(msRemaining),
        remaining: copiersRemaining,
      });
    }

    return msRemaining > estimatedTimeNeeded || slotsRemaining > 2;
  }

  /**
   * Handle a TradeExecutedEvent:
   * 1. Guard against zero-amount trades.
   * 2. Find active copiers for the master vault.
   * 3. Fan-out mirror_trade for each copier.
   */
  private async handleTradeExecuted(event: any, slot: number, signature: string) {
    const eventReceivedAt = Date.now();
    const masterVaultPda = event.masterVault.toString();
    const amountIn: BN = event.amountIn;

    log.info("🔔 TradeExecutedEvent received by ObserverPatternIndexer", {
      masterVault: masterVaultPda,
      amountIn: amountIn.toString(),
      positionId: event.positionId?.toString(),
      tradeType: JSON.stringify(event.tradeType),
      signature,
      slot,
      msElapsedSinceEvent: 0,
    });

    // Guard: skip zero-amount trades — nothing to mirror
    if (amountIn.isZero()) {
      log.warn("Skipping mirror fan-out: master trade amountIn is zero", {
        masterVault: masterVaultPda,
        signature,
      });
      return;
    }

    if (this.disabled) {
      log.warn("ObserverPatternIndexer is disabled — skipping on-chain mirror_trade", {
        masterVault: masterVaultPda,
        signature,
      });
      return;
    }

    const copiers = await this.findActiveCopiers(masterVaultPda);

    if (copiers.length === 0) {
      log.info("No active copiers for this master vault", { masterVaultPda });
      return;
    }

    const msElapsed = Date.now() - eventReceivedAt;
    log.info(`📊 Found ${copiers.length} active copier(s) — starting mirror fan-out`, {
      masterVaultPda,
      msElapsed,
    });

    await this.triggerMirrorTrades(event, copiers, signature, slot, eventReceivedAt);
  }

  /**
   * Find all active, copy-enabled copier vaults for a master vault PDA.
   */
  private async findActiveCopiers(masterVaultPda: string) {
    try {
      return await prisma.copierVault.findMany({
        where: {
          masterExecutionVaultPda: masterVaultPda,
          isPaused: false,
          copyActive: true,
        },
        include: {
          copier: { select: { walletAddress: true, displayName: true } },
          masterExecutionVault: { select: { masterWallet: true, vaultPda: true, id: true } },
        },
      });
    } catch (error: any) {
      log.error("Error querying active copiers", { error: error.message });
      return [];
    }
  }

  /**
   * Fan out mirror trades to all copiers using BullMQ for parallelized execution.
   * Replaces the previous serial batched loop to minimize latency for large copier sets.
   */
  private async triggerMirrorTrades(
    event: any,
    copiers: any[],
    originalSignature: string,
    executionSlot: number,
    eventReceivedAt: number,
  ) {
    const msElapsed = Date.now() - eventReceivedAt;

    log.info("⏱️ Dispatching mirror trades to queue", {
      count: copiers.length,
      msElapsedSinceEvent: msElapsed,
      slotsRemaining: this.getSlotsRemainingInGraceWindow(eventReceivedAt),
    });

    const jobPromises = copiers.map((copier) => {
      const jobData: MirrorTradeJobData = {
        event: {
          positionId: event.positionId?.toString(),
          tokenIn: event.tokenIn.toString(),
          tokenOut: event.tokenOut.toString(),
          amountIn: event.amountIn.toString(),
          price: event.price?.toString(),
          tradeType: event.tradeType,
          minAmountOut: event.minAmountOut?.toString(),
        },
        copier: {
          vaultPda: copier.vaultPda,
          masterExecutionVaultPda: copier.masterExecutionVaultPda,
          balance: copier.balance?.toString() ?? "0",
          maxTradeSizePct: copier.maxTradeSizePct ?? 100,
          id: copier.id,
          masterExecutionVaultId: copier.masterExecutionVault?.id,
        },
        originalSignature,
        executionSlot,
        eventReceivedAt,
      };

      return mirrorTradeQueue.addJob(jobData);
    });

    await Promise.all(jobPromises);

    const totalMsElapsed = Date.now() - eventReceivedAt;
    log.info("✅ All mirror trades dispatched to queue", {
      total: copiers.length,
      dispatchTimeMs: totalMsElapsed - msElapsed,
      totalMsElapsed,
    });
  }

  /**
   * Execute a single mirror trade on-chain and record it in the database.
   *
   * Derives the asset mint from tradeType:
   *  - buy / partialBuy  → tokenOut is the asset being acquired
   *  - sell / partialSell → tokenIn is the asset being sold
   *
   * Copier amount is scaled proportionally: (copierBalance * maxTradeSizePct / 100)
   * capped at the copier's full balance.
   *
   * Uses randomized jitter (10-50ms) instead of linear delay to spread RPC load
   * while minimizing total execution time.
   */
  public async executeMirrorTrade(
    event: any,
    copier: any,
    index: number,
    originalSignature: string,
  ) {
    const jitterMs = MIN_JITTER_MS + Math.random() * (MAX_JITTER_MS - MIN_JITTER_MS);
    await this.sleep(jitterMs);

    const guardResult = this.shouldMirrorTrade(copier, event);
    if (!guardResult.allowed) {
      log.debug("Skipping copier vault — guard rejected", {
        copier: copier.vaultPda,
        reason: guardResult.reason,
      });
      return;
    }

    const isBuy = event.tradeType?.buy != null || event.tradeType?.partialBuy != null;
    const assetMint = new PublicKey(
      isBuy ? event.tokenOut.toString() : event.tokenIn.toString(),
    );

    const copierBalance = BigInt(copier.balance ?? 0);
    const maxTradeSizePct = copier.maxTradeSizePct ?? 100;
    const copierAmount = (copierBalance * BigInt(maxTradeSizePct)) / 100n;

    if (copierAmount === 0n) {
      log.warn("Copier proportional amount is zero — skipping", {
        copier: copier.vaultPda,
        balance: copierBalance.toString(),
        maxTradeSizePct,
      });
      return;
    }

    try {
      const masterVaultPubkey = new PublicKey(copier.masterExecutionVaultPda);
      const copierVaultPubkey = new PublicKey(copier.vaultPda);

      const [masterTradePda] = PublicKey.findProgramAddressSync(
        [Buffer.from("master_trade"), masterVaultPubkey.toBuffer()],
        this.program.programId,
      );
      const [configPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("config")],
        this.program.programId,
      );

      const txSignature = await this.program.methods
        .mirrorTrade({
          masterPositionId: event.positionId ?? new BN(0),
          assetMint,
          tradeType: event.tradeType ?? { buy: {} },
          masterAmount: event.amountIn,
          masterPrice: event.price ?? new BN(0),
        })
        .accountsPartial({
          copierVault: copierVaultPubkey,
          masterVault: masterVaultPubkey,
          masterTrade: masterTradePda,
          config: configPda,
          authority: this.executorKeypair!.publicKey,
        })
        .signers([this.executorKeypair!])
        .rpc();

      log.info("✅ mirror_trade submitted on-chain", {
        copier: copier.vaultPda,
        txSignature,
        amountIn: copierAmount.toString(),
      });

      await this.recordMirrorTrade(copier, event, originalSignature, txSignature, copierAmount);
    } catch (error: any) {
      log.error("❌ Failed to execute on-chain mirror_trade", {
        copier: copier.vaultPda,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Guard: check if this copier vault should participate in this mirror.
   */
  private shouldMirrorTrade(
    copier: any,
    _event: any,
  ): { allowed: boolean; reason?: string } {
    if (copier.isPaused) return { allowed: false, reason: "vault is paused" };
    if (!copier.copyActive) return { allowed: false, reason: "copyActive is false" };
    if (!copier.balance || BigInt(copier.balance) <= 0n) {
      return { allowed: false, reason: "vault balance is zero" };
    }
    return { allowed: true };
  }

  /**
   * Record the mirrored trade in the database, linking it to the master Trade row.
   * Uses the master trade's CUID `id` (not signature) for the masterTradeId FK.
   */
  private async recordMirrorTrade(
    copier: any,
    event: any,
    masterSignature: string,
    mirrorSignature: string,
    copierAmount: bigint,
  ) {
    try {
      // Resolve master trade DB row — we need its CUID id, not signature
      const masterTrade = await prisma.trade.findFirst({
        where: { signature: masterSignature, vaultType: VaultType.MASTER },
        select: { id: true, masterExecutionVaultId: true },
      });

      if (!masterTrade) {
        log.warn("Master trade not yet in DB when recording mirror — will link without FK", {
          masterSignature,
          copier: copier.vaultPda,
        });
      }

      const amountInDecimal = new Decimal(copierAmount.toString()).div(1_000_000_000);
      // Use minAmountOut as a best estimate for amountOut until TradeMirroredEvent arrives
      const amountOutRaw = BigInt(event.minAmountOut?.toString() ?? "0");
      const amountOutDecimal = new Decimal(amountOutRaw.toString()).div(1_000_000_000);

      await prisma.trade.upsert({
        where: { signature: mirrorSignature },
        create: {
          signature: mirrorSignature,
          vaultPda: copier.vaultPda,
          vaultType: VaultType.COPIER,
          copierVaultId: copier.id,
          masterExecutionVaultId: masterTrade?.masterExecutionVaultId ?? copier.masterExecutionVault?.id,
          masterTradeId: masterTrade?.id,
          tokenIn: event.tokenIn.toString(),
          tokenOut: event.tokenOut.toString(),
          amountInRaw: copierAmount,
          amountOutRaw,
          amountInDecimal,
          amountOutDecimal,
          slippage: new Decimal(0),
          status: TradeStatus.CONFIRMED,
        },
        update: {
          amountInRaw: copierAmount,
          amountOutRaw,
          amountInDecimal,
          amountOutDecimal,
          status: TradeStatus.CONFIRMED,
          masterTradeId: masterTrade?.id,
        },
      });

      log.info("📝 Mirror trade recorded in DB", {
        copier: copier.vaultPda,
        mirrorSignature,
        masterTradeId: masterTrade?.id,
      });
    } catch (error: any) {
      log.error("Failed to record mirror trade in DB", {
        error: error.message,
        copier: copier.vaultPda,
      });
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  public async stop() {
    this.isRunning = false;
    if (this.eventListenerId !== null) {
      await this.program.removeEventListener(this.eventListenerId);
      this.eventListenerId = null;
    }
    log.info("🛑 Observer Pattern Indexer stopped");
  }

  public async getStats() {
    try {
      const [totalCopiers, activeCopiers, totalMasters, mirrorTrades] = await Promise.all([
        prisma.copierVault.count({ where: { isPaused: false } }),
        prisma.copierVault.count({ where: { copyActive: true } }),
        prisma.masterExecutionVault.count({ where: { isPaused: false } }),
        prisma.trade.count({ where: { vaultType: "COPIER" } }),
      ]);

      return {
        isRunning: this.isRunning,
        disabled: this.disabled,
        totalCopiers,
        activeCopiers,
        totalMasters,
        mirrorTrades,
      };
    } catch (error: any) {
      log.error("Error getting stats", { error: error.message });
      return {
        isRunning: this.isRunning,
        disabled: this.disabled,
        totalCopiers: 0,
        activeCopiers: 0,
        totalMasters: 0,
        mirrorTrades: 0,
      };
    }
  }
}

let observerPatternIndexer: ObserverPatternIndexer | null = null;

export function initializeObserverPatternIndexer() {
  if (!observerPatternIndexer) {
    observerPatternIndexer = new ObserverPatternIndexer();
  }
  return observerPatternIndexer;
}

export { observerPatternIndexer };
