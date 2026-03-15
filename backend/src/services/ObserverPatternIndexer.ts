// backend/src/services/ObserverPatternIndexer.ts
// Observer Pattern Indexer - Handles copy trading logic

import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { Program, BN, Wallet, AnchorProvider } from "@coral-xyz/anchor";
import { Zephyr } from "../target/types/zephyr";
import { prisma } from "../database/client";
import solanaService from "./SolanaService";
import logger from "../config/logger";
import bs58 from "bs58";
import IDL_JSON from "../target/idl/zephyr.json"; // Import the JSON directly

const log = logger.child({ module: "ObserverPatternIndexer" });

/**
 * ObserverPatternIndexer handles the copy trading observer pattern.
 * Listens for TradeExecutedEvent and triggers mirror_trade for copiers.
 */
class ObserverPatternIndexer {
  private connection: Connection;
  private program: Program<Zephyr>;
  private isRunning: boolean = false;
  private executorKeypair: Keypair;
  private eventListenerId: number | null = null;
  constructor() {
    this.connection = solanaService.getConnection();
    // this.program = program; // No longer passed as arg

    const privateKey = process.env.EXECUTOR_PRIVATE_KEY;
    if (!privateKey) {
      throw new Error("EXECUTOR_PRIVATE_KEY not found in environment variables");
    }
    this.executorKeypair = Keypair.fromSecretKey(bs58.decode(privateKey));

    // Re-initialize program with executor wallet for signing
    const wallet = new Wallet(this.executorKeypair);
    const provider = new AnchorProvider(this.connection, wallet, AnchorProvider.defaultOptions());
    this.program = new Program<Zephyr>(IDL_JSON as any, provider);
  }

  /**
   * Start listening for TradeExecutedEvent
   */
  public async start() {
    if (this.isRunning) {
      log.info("Observer Pattern Indexer already running");
      return;
    }

    this.isRunning = true;
    log.info("🔄 Starting Observer Pattern Indexer for copy trading...");

    this.eventListenerId = this.program.addEventListener(
      "tradeExecutedEvent",
      async (event: any, slot: number, signature: string) => {
        try {
          await this.handleTradeExecuted(event, slot, signature);
        } catch (error: any) {
          log.error("Error handling TradeExecutedEvent:", {
            error: error.message,
            signature,
          });
        }
      },
    );

    log.info("✅ Observer Pattern Indexer active");
  }

  /**
   * Handle TradeExecutedEvent and trigger mirror trades
   */
  private async handleTradeExecuted(event: any, slot: number, signature: string) {
    log.info("🔔 TradeExecutedEvent detected", {
      masterVault: event.masterVault.toString(),
      signature,
      slot,
    });

    const masterVaultPda = event.masterVault.toString();
    const copiers = await this.findActiveCopiers(masterVaultPda);

    if (copiers.length === 0) {
      log.debug("No active copiers for this master", { masterVaultPda });
      return;
    }

    log.info(`📊 Found ${copiers.length} copiers to mirror`);
    await this.triggerMirrorTrades(event, copiers, signature);
  }

  /**
   * Find active copiers for a master vault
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
          masterExecutionVault: { select: { masterWallet: true, vaultPda: true } },
        },
      });
    } catch (error: any) {
      log.error("Error finding copiers", { error: error.message });
      return [];
    }
  }

  /**
   * Trigger mirror trades for all copiers
   */
  private async triggerMirrorTrades(event: any, copiers: any[], originalSignature: string) {
    const results = await Promise.allSettled(
      copiers.map((copier, idx) => this.executeMirrorTrade(event, copier, idx, originalSignature)),
    );

    const successful = results.filter((r) => r.status === "fulfilled").length;
    const failed = results.filter((r) => r.status === "rejected").length;

    log.info("Mirror trades fan-out complete", { total: copiers.length, successful, failed });
  }

  /**
   * Execute mirror trade for single copier
   */
  private async executeMirrorTrade(
    event: any,
    copier: any,
    index: number,
    originalSignature: string,
  ) {
    // Basic jitter to prevent RPC hammering, though in production we'd use a queue
    await this.sleep(index * 50);

    const shouldMirror = this.shouldMirrorTrade(copier, event);
    if (!shouldMirror.allowed) {
      log.debug("Skipping copier", { copier: copier.vaultPda, reason: shouldMirror.reason });
      return;
    }

    try {
      const masterVaultPubkey = new PublicKey(copier.masterExecutionVaultPda);
      const copierVaultPubkey = new PublicKey(copier.vaultPda);
      const assetMint = new PublicKey(event.tokenOut); // Assuming tokenOut is the asset being bought/sold

      // Derive MasterTrade PDA (Deterministic Slot Execution)
      const [masterTradePda] = PublicKey.findProgramAddressSync(
        [Buffer.from("master_trade"), masterVaultPubkey.toBuffer()],
        this.program.programId,
      );

      const [configPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("config")],
        this.program.programId,
      );

      // Execute on-chain mirror_trade
      const txSignature = await this.program.methods
        .mirrorTrade({
          masterPositionId: event.positionId || new BN(0), // Ensure positionId is in event
          assetMint: assetMint,
          tradeType: event.tradeType || { buy: {} }, // Match IDL enum
          masterAmount: event.amountIn,
          masterPrice: event.price || new BN(0),
        })
        .accountsPartial({
          copierVault: copierVaultPubkey,
          masterVault: masterVaultPubkey,
          masterTrade: masterTradePda,
          config: configPda,
          authority: this.executorKeypair.publicKey,
        })
        .signers([this.executorKeypair])
        .rpc();

      log.info("✅ Mirror trade executed on-chain", {
        copier: copier.vaultPda,
        signature: txSignature,
      });

      await this.recordMirrorTrade(copier, event, originalSignature, txSignature);
    } catch (error: any) {
      log.error("Failed to execute on-chain mirror trade", {
        copier: copier.vaultPda,
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Check if copier should mirror trade
   */
  private shouldMirrorTrade(copier: any, _event: any): { allowed: boolean; reason?: string } {
    if (copier.isPaused) return { allowed: false, reason: "Paused" };
    if (!copier.copyActive) return { allowed: false, reason: "Copy inactive" };
    if (copier.balance <= BigInt(0)) return { allowed: false, reason: "No balance" };

    // More complex risk checks can be added here
    return { allowed: true };
  }

  /**
   * Record mirror trade in database
   */
  private async recordMirrorTrade(copier: any, event: any, originalSig: string, mirrorSig: string) {
    try {
      await prisma.trade.create({
        data: {
          signature: mirrorSig,
          vaultPda: copier.vaultPda,
          vaultType: "COPIER",
          copierVaultId: copier.id,
          tokenIn: event.tokenIn.toString(),
          tokenOut: event.tokenOut.toString(),
          amountInRaw: BigInt(event.amountIn.toString()),
          amountOutRaw: BigInt(event.minAmountOut.toString()),
          // These should be adjusted based on actual fill from on-chain event later
          amountInDecimal: Number(event.amountIn.toString()) / 1e9,
          amountOutDecimal: Number(event.minAmountOut.toString()) / 1e9,
          slippage: 0,
          status: "CONFIRMED",
          masterTradeId: originalSig, // Link to master trade signature
        },
      });

      log.info("📝 Mirror trade recorded in DB", { copier: copier.vaultPda });
    } catch (error: any) {
      log.error("Failed to record mirror trade in DB", { error: error.message });
    }
  }

  private sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
  }

  public async stop() {
    this.isRunning = false;
    if (this.eventListenerId !== null) {
      await this.program.removeEventListener(this.eventListenerId);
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

      return { isRunning: this.isRunning, totalCopiers, activeCopiers, totalMasters, mirrorTrades };
    } catch (error: any) {
      log.error("Error getting stats", { error: error.message });
      return {
        isRunning: this.isRunning,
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
