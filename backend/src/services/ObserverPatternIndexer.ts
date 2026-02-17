// backend/src/services/ObserverPatternIndexer.ts
// Observer Pattern Indexer - Handles copy trading logic

import { Connection, PublicKey } from "@solana/web3.js";
import { Program, BN } from "@coral-xyz/anchor";
import { Zephyr } from "../target/types/zephyr";
import { prisma } from "../database/client";
import solanaService from "./SolanaService";
import logger from "../config/logger";
import { Decimal } from "@prisma/client/runtime/client"; // Import Decimal
import { sl, th, tr } from "zod/v4/locales";
import { any } from "zod";

const log = logger.child({ module: "ObservePatternIndexer" });

/**
 * ObserverPatternIndexer handles the copy trading observer pattern.
 * Listens for Tradeexecuted and triggers mirror_trade for copiers.
 *
 * Works ALONGSIDE existing IndexerService:
 * - IndexerService: Syncs vault state (balances, stats)
 * - ObserverPatternIndexer: Handles copy trading (master -> copier mirror)
 */
class ObservePatternIndexer {
  private connection: Connection;
  private program: Program<Zephyr>;
  private isRunning: boolean = false;
  private eventListenerId: number | null = null;

  constructor(program: Program<Zephyr>) {
    this.connection = solanaService.getConnection();
    this.program = program;
  }

  /**
   * Start listening for TradeExecutedEvent
   */
  public async start() {
    if (this.isRunning) {
      log.info("Observer Pattern indexer already running");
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
          log.error("Every handling TradeexecutedEvent:", {
            error: error.message,
            signature,
          });
        }
      },
    );

    log.info("✅ Observer Pattern Indexer active");
  }

  /**
   * Handle TradeExecutedEvent and trigger mirror trade
   */
  private async handleTradeExecuted(
    event: any,
    slot: number,
    signature: string,
  ) {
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
        },
        include: {
          copier: { select: { walletAddress: true, displayName: true } },
          masterExecutionVault: {
            select: { masterWallet: true, vaultPda: true },
          },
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
  private async triggerMirrorTrades(
    event: any,
    copiers: any[],
    originalSignature: string,
  ) {
    const results = await Promise.allSettled(
      copiers.map((copier, idx) =>
        this.executeMirrorTrade(event, copier, idx, originalSignature),
      ),
    );

    const successful = results.filter((r) => r.status === "fulfilled").length;
    const failed = results.filter((r) => r.status === "rejected").length;

    log.info("Mirror trades complete", {
      total: copiers.length,
      successful,
      failed,
    });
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
    await this.sleep(index * 100); // Rate limiting

    const shouldMirror = this.shouldMirrorTrade(copier, event);
    if (!shouldMirror.allowed) {
      log.debug("Skipping copier", {
        copier: copier.vaultPda,
        reason: shouldMirror.reason,
      });
      return;
    }

    const proportionalAmount = this.calculateProportionalAmount(
      event.amountIn,
      copier.balance,
    );

    log.info("🎯 Mirror trade triggered", {
      copier: copier.vaultPda,
      proportionalAmount,
    });

    // TODO: Execute on-chain mirror_trade after smart contract integration
    await this.recordMirrorTrade(
      copier,
      event,
      originalSignature,
      proportionalAmount,
    );
  }

  /**
   * Check if copier should mirror trade
   */
  private shouldMirrorTrade(
    copier: any,
    event: any,
  ): {
    allowed: boolean;
    reason?: string;
  } {
    if (copier.isPaused) return { allowed: false, reason: "Paused" };
    if (copier.balance <= BigInt(0))
      return { allowed: false, reason: "No balance" };

    const proportionalAmount = this.calculateProportionalAmount(
      event.amountIn,
      copier.balance,
    );
    const maxTradeSize =
      (Number(copier.balance) * copier.maxTradeSizePct) / 100;

    if (proportionalAmount > maxTradeSize) {
      return { allowed: false, reason: "Exceeds risk limit" };
    }

    return { allowed: true };
  }

  /**
   * Calculate proportional amount
   */
  private calculateProportionalAmount(masterAmount: BN, copierBalance: bigint) {
    // simplified 1:1 for now - TODO: Use actual master balance ratio
    return masterAmount.toNumber();
  }

  /**
   * Record mirror trade in database
   */
  private async recordMirrorTrade(
    copier: any,
    event: any,
    originalSig: string,
    amount: number,
  ) {
    try {
      const mirrorSig = `MIRROR_${originalSig.slice(0, 20)}_${copier.vaultPda.slice(0, 8)}`;

      await prisma.trade.create({
        data: {
          signature: mirrorSig,
          vaultPda: copier.vaultPda,
          vaultType: "COPIER",
          copierVaultId: copier.id,
          tokenIn: event.tokenIn.toString(),
          tokenOut: event.tokenOut.toString(),
          amountInRaw: BigInt(amount),
          amountOutRaw: BigInt(event.minAmountOut.toString()),
          amountInDecimal: new Decimal(amount).div(new Decimal(1_000_000_000)), // Assuming 9 decimals for SOL
          amountOutDecimal: new Decimal(Number(event.minAmountOut.toString())).div(new Decimal(1_000_000_000)), // Assuming 9 decimals for SOL
          slippage: new Decimal(0),
          status: "PENDING",
        },
      });

      log.info("✅ Mirror trade recorded", { copier: copier.vaultPda });
    } catch (error: any) {
      log.error("Failed to record mirror trade", { error: error.message });
    }
  }

  private sleep(ms: number) {
    return new Promise((r) => setTimeout(r, ms));
  }

  public async stop() {
    this.isRunning = false;
    if (this.eventListenerId != null) {
        await this.program.removeEventListener(this.eventListenerId);
    }
    log.info("🛑 Observer Pattern Indexer stopped");
  }

  public async getStats() {
    try {
        const [totalCopiers, activeCopiers, totalMasters, mirrorTrades] = await Promise.all([
            prisma.copierVault.count(), // Count all copiers
            prisma.copierVault.count({ where: { isPaused: false } }), // Active copiers are not paused
            prisma.masterExecutionVault.count({ where: { isPaused: false }}), // Active masters are not paused
            prisma.trade.count({ where: { vaultType: "COPIER" } }),
        ])

        return {
            isRunning: this.isRunning,
            totalCopiers,
            activeCopiers,
            totalMasters,
            mirrorTrades
        };
    } catch (error: any) {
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

let observerPatternIndexer: ObservePatternIndexer | null = null;

export function initializeObserverPatternIndexer(program: Program<Zephyr>) {
    if(!observerPatternIndexer) {
        observerPatternIndexer = new ObservePatternIndexer(program);
    }
    return observerPatternIndexer;
}

export { observerPatternIndexer };