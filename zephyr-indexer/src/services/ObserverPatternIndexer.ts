// zephyr-indexer/src/services/ObserverPatternIndexer.ts
// Observer Pattern Indexer - Handles copy trading logic

import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { Program, BN, Wallet, AnchorProvider } from "@coral-xyz/anchor";
import { Zephyr, IDL } from "@zephyr/program";
import { prisma, VaultType, TradeStatus } from "@zephyr/db";
import { solanaService } from "@zephyr/core";
import { logger } from "@zephyr/core";
import { Decimal } from "@prisma/client/runtime/client";
import bs58 from "bs58";
import { jitoService } from "./JitoService";
import { TransactionMessage, VersionedTransaction } from "@solana/web3.js";

const IDL_JSON = IDL;

const log = logger.child({ module: "ObserverPatternIndexer" });

const SLOT_GRACE_WINDOW = 50;

/**
 * Blocks per second used to translate wall-clock time into slots.
 *
 * Solana's slot time is staged down from 400ms to 200ms (SIMD-0525, one ~50ms
 * step per feature gate): 400ms→2.5, 350ms→~2.857, 300ms→~3.333,
 * 250ms→4, 200ms→5. The value must track the network's current stage or the
 * grace-window estimate drifts (a 50-slot window is ~20s at 400ms but only
 * ~10s at 200ms). Override via SLOTS_PER_SECOND when a gate activates.
 */
const SLOTS_PER_SECOND = (() => {
  const raw = Number(process.env.SLOTS_PER_SECOND);
  return Number.isFinite(raw) && raw > 0 ? raw : 2.5;
})();
const MAX_JITTER_MS = 20;
const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 50;

const dummyWallet = {
  publicKey: new PublicKey("11111111111111111111111111111111"),
  signAllTransactions: async (txs: any) => txs,
  signTransaction: async (tx: any) => tx,
};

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
      const wallet = new Wallet(dummyWallet as any);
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

    log.info(
      "✅ Observer Pattern Indexer active — listening for TradeExecutedEvent",
    );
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
   * Execute a single mirror trade for a copier (called from MirrorTradeQueue).
   * Uses Jito for fast confirmation.
   */
  public async executeMirrorTrade(
    event: {
      positionId?: BN;
      tokenIn: PublicKey;
      tokenOut: PublicKey;
      amountIn: BN;
      price?: BN;
      tradeType: any;
      minAmountOut?: BN;
    },
    copier: {
      vaultPda: string;
      masterExecutionVaultPda: string;
      balance: string;
      maxTradeSizePct: number;
      id: string;
      masterExecutionVaultId: string;
    },
    _retryCount: number,
    originalSignature: string,
  ) {
    if (this.disabled) return;

    try {
      const { blockhash } =
        await this.connection.getLatestBlockhash("confirmed");

      const [configPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("config")],
        this.program.programId,
      );
      const config = await this.program.account.config.fetch(configPda);
      const feeWallet = config.feeWallet;
      const jitoTipAccount = jitoService.getRandomTipAccount();

      const isBuy =
        event.tradeType?.buy != null || event.tradeType?.partialBuy != null;
      const assetMint = new PublicKey(
        isBuy ? event.tokenOut.toString() : event.tokenIn.toString(),
      );

      const copierBalance = BigInt(copier.balance ?? 0);
      const maxTradeSizePct = copier.maxTradeSizePct ?? 100;
      const copierAmount = (copierBalance * BigInt(maxTradeSizePct)) / 100n;

      if (copierAmount === 0n) {
        log.warn("Skipping mirror trade — copier balance is zero", {
          copier: copier.vaultPda,
        });
        return;
      }

      const masterVaultPubkey = new PublicKey(copier.masterExecutionVaultPda);
      const copierVaultPubkey = new PublicKey(copier.vaultPda);
      const [masterTradePda] = PublicKey.findProgramAddressSync(
        [Buffer.from("master_trade"), masterVaultPubkey.toBuffer()],
        this.program.programId,
      );

      const ix = await this.program.methods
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
          platformFeeWallet: feeWallet,
          authority: this.executorKeypair!.publicKey,
          jitoTipWallet: jitoTipAccount,
          systemProgram: SystemProgram.programId,
        })
        .instruction();

      const messageV0 = new TransactionMessage({
        payerKey: this.executorKeypair!.publicKey,
        recentBlockhash: blockhash,
        instructions: [ix],
      }).compileToLegacyMessage();

      const tx = new VersionedTransaction(messageV0);
      tx.sign([this.executorKeypair!]);

      const signature = bs58.encode(tx.signatures[0]);

      await jitoService.sendBundle([tx]);

      log.info("✅ Mirror trade executed via queue", {
        copier: copier.vaultPda,
        signature,
        masterSignature: originalSignature,
      });

      await this.recordMirrorTrade(
        copier,
        event,
        originalSignature,
        signature,
        copierAmount,
      );
    } catch (error: any) {
      log.error("❌ Failed to execute mirror trade from queue", {
        error: error.message,
        copier: copier.vaultPda,
        masterSignature: originalSignature,
      });
      throw error;
    }
  }

  /**
   * Check if we should proceed with execution based on remaining grace window.
   */
  private shouldProceedWithExecution(
    eventReceivedAt: number,
    copiersRemaining: number,
  ): boolean {
    const slotsRemaining = this.getSlotsRemainingInGraceWindow(eventReceivedAt);
    const estimatedTimePerCopier = BATCH_SIZE * (MAX_JITTER_MS + 500);
    const msRemaining = (slotsRemaining / SLOTS_PER_SECOND) * 1000;
    const estimatedTimeNeeded =
      copiersRemaining > BATCH_SIZE
        ? Math.ceil(copiersRemaining / BATCH_SIZE) *
          (BATCH_DELAY_MS + estimatedTimePerCopier)
        : copiersRemaining * (MAX_JITTER_MS + 200);

    if (slotsRemaining <= 2) {
      log.warn(
        "⚠️ Grace window nearly expired — executing remaining copiers immediately",
        {
          slotsRemaining,
          msRemaining: Math.round(msRemaining),
          remaining: copiersRemaining,
        },
      );
    }

    return msRemaining > estimatedTimeNeeded || slotsRemaining > 2;
  }

  /**
   * Handle a TradeExecutedEvent:
   * 1. Guard against zero-amount trades.
   * 2. Find active copiers for the master vault.
   * 3. Fan-out mirror_trade for each copier.
   */
  private async handleTradeExecuted(
    event: any,
    slot: number,
    signature: string,
  ) {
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
      log.warn(
        "ObserverPatternIndexer is disabled — skipping on-chain mirror_trade",
        {
          masterVault: masterVaultPda,
          signature,
        },
      );
      return;
    }

    const copiers = await this.findActiveCopiers(masterVaultPda);

    if (copiers.length === 0) {
      log.info("No active copiers for this master vault", { masterVaultPda });
      return;
    }

    const msElapsed = Date.now() - eventReceivedAt;
    log.info(
      `📊 Found ${copiers.length} active copier(s) — starting mirror fan-out`,
      {
        masterVaultPda,
        msElapsed,
      },
    );

    await this.triggerMirrorTrades(
      event,
      copiers,
      signature,
      slot,
      eventReceivedAt,
    );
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
          masterExecutionVault: {
            select: { masterWallet: true, vaultPda: true, id: true },
          },
        },
      });
    } catch (error: any) {
      log.error("Error querying active copiers", { error: error.message });
      return [];
    }
  }

  /**
   * Fan out mirror trades to all copiers using Jito bundles for atomic execution.
   */
  private async triggerMirrorTrades(
    event: any,
    copiers: any[],
    originalSignature: string,
    executionSlot: number,
    eventReceivedAt: number,
  ) {
    const msElapsed = Date.now() - eventReceivedAt;
    const copierChunks = this.chunk(copiers, BATCH_SIZE);

    log.info("⏱️ Dispatching mirror trades via Jito bundles", {
      count: copiers.length,
      bundles: copierChunks.length,
      msElapsedSinceEvent: msElapsed,
      slotsRemaining: this.getSlotsRemainingInGraceWindow(eventReceivedAt),
    });

    const bundlePromises = copierChunks.map((chunk, index) =>
      this.executeMirrorTradeBundle(
        event,
        chunk,
        index,
        originalSignature,
        eventReceivedAt,
      ),
    );

    await Promise.all(bundlePromises);

    const totalMsElapsed = Date.now() - eventReceivedAt;
    log.info("✅ All mirror trade bundles dispatched", {
      total: copiers.length,
      bundles: copierChunks.length,
      totalMsElapsed,
    });
  }

  private chunk<T>(array: T[], size: number): T[][] {
    const chunks = [];
    for (let i = 0; i < array.length; i += size) {
      chunks.push(array.slice(i, i + size));
    }
    return chunks;
  }

  /**
   * Execute a bundle of mirror trades via Jito.
   */
  private async executeMirrorTradeBundle(
    event: any,
    copiers: any[],
    bundleIndex: number,
    originalSignature: string,
    _eventReceivedAt: number,
  ) {
    if (this.disabled) return;

    try {
      const { blockhash } =
        await this.connection.getLatestBlockhash("confirmed");
      const transactions: VersionedTransaction[] = [];
      const recordPromises: Promise<any>[] = [];

      const [configPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("config")],
        this.program.programId,
      );
      const config = await this.program.account.config.fetch(configPda);
      const feeWallet = config.feeWallet;
      const jitoTipAccount = jitoService.getRandomTipAccount();

      for (const copier of copiers) {
        const guardResult = this.shouldMirrorTrade(copier, event);
        if (!guardResult.allowed) continue;

        const isBuy =
          event.tradeType?.buy != null || event.tradeType?.partialBuy != null;
        const assetMint = new PublicKey(
          isBuy ? event.tokenOut.toString() : event.tokenIn.toString(),
        );

        const copierBalance = BigInt(copier.balance ?? 0);
        const maxTradeSizePct = copier.maxTradeSizePct ?? 100;
        const copierAmount = (copierBalance * BigInt(maxTradeSizePct)) / 100n;

        if (copierAmount === 0n) continue;

        const masterVaultPubkey = new PublicKey(copier.masterExecutionVaultPda);
        const copierVaultPubkey = new PublicKey(copier.vaultPda);
        const [masterTradePda] = PublicKey.findProgramAddressSync(
          [Buffer.from("master_trade"), masterVaultPubkey.toBuffer()],
          this.program.programId,
        );

        // Build the instruction
        const ix = await this.program.methods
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
            platformFeeWallet: feeWallet,
            authority: this.executorKeypair!.publicKey,
            jitoTipWallet: jitoTipAccount,
            systemProgram: SystemProgram.programId,
          })
          .instruction();

        const messageV0 = new TransactionMessage({
          payerKey: this.executorKeypair!.publicKey,
          recentBlockhash: blockhash,
          instructions: [ix],
        }).compileToLegacyMessage();

        const tx = new VersionedTransaction(messageV0);
        tx.sign([this.executorKeypair!]);

        const signature = bs58.encode(tx.signatures[0]);
        transactions.push(tx);

        // Prepare DB record
        recordPromises.push(
          this.recordMirrorTrade(
            copier,
            event,
            originalSignature,
            signature,
            copierAmount,
          ),
        );
      }

      if (transactions.length > 0) {
        const bundleId = await jitoService.sendBundle(transactions);
        log.info(`📦 Jito bundle ${bundleIndex} sent`, {
          bundleId,
          txCount: transactions.length,
          firstTx: bs58.encode(transactions[0].signatures[0]),
        });

        // Wait for all DB records to be created
        await Promise.all(recordPromises);
      }
    } catch (error: any) {
      log.error(`❌ Failed to execute Jito bundle ${bundleIndex}`, {
        error: error.message,
        masterSignature: originalSignature,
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
    if (!copier.copyActive)
      return { allowed: false, reason: "copyActive is false" };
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
      // 1. Robust Master Trade Linkage: Wait up to 5s for the main indexer to create the master trade row.
      // This avoids "will link without FK" warnings and ensures UI shows correct master trade data.
      let masterTrade = null;
      for (let i = 0; i < 5; i++) {
        masterTrade = await prisma.trade.findFirst({
          where: { signature: masterSignature, vaultType: VaultType.MASTER },
          select: {
            id: true,
            masterExecutionVaultId: true,
            tokenIn: true,
            tokenOut: true,
          },
        });
        if (masterTrade) break;
        await this.sleep(1000);
      }

      if (!masterTrade) {
        log.warn(
          "Master trade not yet in DB when recording mirror — linking with metadata from event",
          {
            masterSignature,
            copier: copier.vaultPda,
          },
        );
      }

      // 2. Resolve token metadata for correct decimal handling.
      // The old logic divided everything by 1e9, which broke non-SOL tokens (e.g. JUP 1e6).
      const tokenIn = event.tokenIn.toString();
      const tokenOut = event.tokenOut.toString();

      const [metaIn, metaOut] = await Promise.all([
        import("@zephyr/core").then((m) =>
          m.getTokenMetadata(this.connection, tokenIn),
        ),
        import("@zephyr/core").then((m) =>
          m.getTokenMetadata(this.connection, tokenOut),
        ),
      ]);

      const amountInDecimal = new Decimal(copierAmount.toString()).div(
        Math.pow(10, metaIn.decimals),
      );

      // Use minAmountOut as a best estimate for amountOut until TradeMirroredEvent arrives
      // Scaling it proportionally from the master's trade.
      const masterAmountIn = BigInt(event.amountIn.toString());
      const masterAmountOut = BigInt(event.minAmountOut?.toString() ?? "0");

      let amountOutRaw = 0n;
      if (masterAmountIn > 0n) {
        amountOutRaw = (copierAmount * masterAmountOut) / masterAmountIn;
      }

      const amountOutDecimal = new Decimal(amountOutRaw.toString()).div(
        Math.pow(10, metaOut.decimals),
      );

      const isBuy =
        event.tradeType?.buy != null || event.tradeType?.partialBuy != null;
      const assetMint = isBuy ? tokenOut : tokenIn;

      await prisma.trade.upsert({
        where: { signature: mirrorSignature },
        create: {
          signature: mirrorSignature,
          vaultPda: copier.vaultPda,
          vaultType: VaultType.COPIER,
          copierVaultId: copier.id,
          masterExecutionVaultId:
            masterTrade?.masterExecutionVaultId ??
            copier.masterExecutionVault?.id,
          masterTradeId: masterTrade?.id,
          tokenIn,
          tokenOut,
          tokenInSymbol: metaIn.symbol,
          tokenOutSymbol: metaOut.symbol,
          amountInRaw: copierAmount,
          amountOutRaw,
          amountInDecimal,
          amountOutDecimal,
          slippage: new Decimal(0),
          status: TradeStatus.CONFIRMED,
          tradeType: this.resolveTradeType(event.tradeType),
          assetMint,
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
        amountIn: amountInDecimal.toString(),
        amountOut: amountOutDecimal.toString(),
      });
    } catch (error: any) {
      log.error("Failed to record mirror trade in DB", {
        error: error.message,
        copier: copier.vaultPda,
      });
    }
  }

  private resolveTradeType(tradeType: any): string {
    if (tradeType?.buy) return "BUY";
    if (tradeType?.sell) return "SELL";
    if (tradeType?.partialSell) return "PARTIAL_SELL";
    return "BUY";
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
      const [totalCopiers, activeCopiers, totalMasters, mirrorTrades] =
        await Promise.all([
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
