// backend/src/services/EventListenerService.ts

import { Connection, PublicKey } from "@solana/web3.js";
import { prisma } from "@zephyr/db";
import { VaultEventType, VaultType } from "@zephyr/db";
import { logger } from "@zephyr/core";
import { Decimal } from "@prisma/client/runtime/client";
import { jupiterService } from "./JupiterService";
import { cachingService } from "./RedisCachingService";

const log = logger.child({ module: "EventListener" });

const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SOL_PRICE_USD = new Decimal(150); // TODO: fetch from real-time price service

// Slippage Protection Constants
const DEFAULT_SLIPPAGE_BPS = 50; // 0.5% default
const SLIPPAGE_BUFFER_BPS = 50; // 0.5% buffer for network conditions
const COPY_GUARD_THRESHOLD = 5; // 5% - block trades beyond this impact

export interface VaultEvent {
  type: VaultEventType;
  vaultAddress: string;
  timestamp: Date;
  signature: string;
  data: Record<string, any>; // Raw data payload
}

/**
 * Get user's display name from database, fallback to truncated wallet
 */
// async function getUserDisplayName(walletAddress: string): Promise<string> {
//   const user = await prisma.user.findUnique({
//     where: { walletAddress },
//     select: { displayName: true },
//   });
//   return user?.displayName || walletAddress.slice(0, 8);
// }

/**
 * EventListenerService listens to on-chain vault events and
 * synchronizes them into the database.
 * It centralizes event handling, logging, and persistence for
 * vault lifecycle, balance, trade, and status changes.
 */
class EventListenerService {
  private connection: Connection;
  private programId: PublicKey;

  /**
   * Create a new EventListenerService bound to a Solana connection and program.
   * It uses the provided connection and program identifier to interpret and
   * handle incoming events.
   */
  constructor(connection: Connection, programId: PublicKey) {
    this.connection = connection;
    this.programId = programId;
  }

  /**
   * Handle a vault creation event and confirm its activation in the database.
   * This logs the creation, persists the event,
   * and marks the corresponding vault as active.
   */
  public async handleVaultCreated(event: VaultEvent) {
    log.info("🎉 Vault Created Event Detected", {
      vaultAddress: event.vaultAddress,
      signature: event.signature,
      data: event.data,
    });

    await this.storeEvent(event);

    if (event.data.vaultType === "MASTER") {
      const masterWallet = event.data.masterWallet as string;
      await prisma.masterExecutionVault.upsert({
        where: { vaultPda: event.vaultAddress },
        update: { isPaused: false },
        create: {
          vaultPda: event.vaultAddress,
          masterWallet,
          programId: this.programId.toString(),
          bump: event.data.bump ?? 1,
          user: {
            connectOrCreate: {
              where: { walletAddress: masterWallet },
              create: {
                walletAddress: masterWallet,
                displayName: masterWallet.slice(0, 8),
                avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${masterWallet}`,
              },
            },
          },
        },
      });
    } else {
      const copierWallet = event.data.copierWallet as string;
      const masterVaultPda = event.data.masterVaultPda as string;
      const masterVault = await prisma.masterExecutionVault.findUnique({
        where: { vaultPda: masterVaultPda },
        select: { id: true },
      });
      if (masterVault) {
        await prisma.copierVault.upsert({
          where: { vaultPda: event.vaultAddress },
          update: { isPaused: false },
          create: {
            vaultPda: event.vaultAddress,
            copierWallet,
            masterExecutionVaultId: masterVault.id,
            masterExecutionVaultPda: masterVaultPda,
            programId: this.programId.toString(),
            bump: event.data.bump ?? 1,
            maxLossPct: event.data.maxLossPct ?? 0,
            maxTradeSizePct: event.data.maxTradeSizePct ?? 100,
            maxDrawdownPct: event.data.maxDrawdownPct ?? 0,
            user: {
              connectOrCreate: {
                where: { walletAddress: copierWallet },
                create: {
                  walletAddress: copierWallet,
                  displayName: copierWallet.slice(0, 8),
                  avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${copierWallet}`,
                },
              },
            },
          },
        });
      } else {
        log.warn("Copier vault event received but master vault not found", {
          vaultAddress: event.vaultAddress,
          masterVaultPda,
        });
      }
    }

    // We could trigger additional actions here:
    // - Send notification to master trader
    // - Update analytics
    // - Trigger sync
  }

  /**
   * Handle a deposit event and update vault balances accordingly.
   * This logs the deposit, records the event, and adjusts copier
   * or master vault balances in the database.
   */
  public async handleDeposit(event: VaultEvent) {
    const { amount, vaultAddress, newBalance, signature, depositor } = event.data;

    log.info("💰 Deposit Event Detected", {
      vaultAddress: vaultAddress,
      amount: amount,
      depositor: depositor,
      signature: signature,
    });

    await this.storeEvent(event);

    if (event.data && event.data.vaultType === "MASTER") {
      await prisma.masterExecutionVault.update({
        where: { vaultPda: event.vaultAddress.toString() },
        data: {
          balance: BigInt(newBalance),
          totalDeposits: { increment: BigInt(amount) },
          updatedAt: new Date(),
        },
        include: { user: true },
      });
    } else {
      await prisma.copierVault.update({
        where: { vaultPda: event.vaultAddress.toString() },
        data: {
          balance: BigInt(newBalance),
          totalDeposited: { increment: BigInt(amount) },
          updatedAt: new Date(),
          // Peak balance is handled by the contract, but we can sync it here if exposed
          peakBalance: BigInt(newBalance) > BigInt(0) ? BigInt(newBalance) : undefined,
        },
        include: { copier: true },
      });
    }

    // Invalidate AUM cache so leaderboard picks up new balance
    try {
      const vaultRecord = await prisma.masterExecutionVault.findUnique({
        where: { vaultPda: event.vaultAddress.toString() },
        select: { id: true },
      });
      if (vaultRecord) {
        await cachingService.delete(`master:${vaultRecord.id}:aum`);
      }
    } catch {
      /* non-critical */
    }
  }

  /**
   * Handle a withdrawal event and reduce the tracked vault balance.
   * This logs the withdrawal, stores the event, and updates the
   * copier vault balance in the database.
   */
  public async handleWithdrawal(event: VaultEvent) {
    const { amount, newBalance, signature, withdrawer, vaultAddress } = event.data;

    log.info("💸 Withdrawal Event Detected", {
      vaultAddress: vaultAddress,
      amount: amount,
      withdrawer: withdrawer,
      signature: signature,
    });

    await this.storeEvent(event);

    // update vault balance

    await prisma.copierVault.update({
      where: { vaultPda: vaultAddress },
      data: {
        balance: BigInt(newBalance),
        updatedAt: new Date(),
      },
      include: { copier: true },
    });
  }

  /**
   * Handle a trade execution event and record the trade for the master vault.
   * This creates an accounting entry for the trade in both raw and
   * decimal formats and emits logs for downstream copy trading.
   */

  public async handleTradeExecuted(event: VaultEvent) {
    const {
      tokenIn,
      tokenOut,
      amountIn,
      minAmountOut,
      masterVault,
      signature,
      realizedProfit,
      oraclePrice,
    } = event.data;

    log.info("🔄 Trade Executed Event Detected", {
      masterVault: masterVault,
      tokenIn: tokenIn,
      tokenOut: tokenOut,
      amountIn: amountIn,
      minAmountOut: minAmountOut,
      signature: signature,
    });

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 🛡️ SLIPPAGE PROTECTION - Dynamic slippage for copiers
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    let priceImpactPct = 0;
    let copierSlippageBps = DEFAULT_SLIPPAGE_BPS;
    let shouldSkipCopy = false;
    let skipReason = "";

    try {
      // Get Jupiter quote to calculate price impact for the master's trade size
      const quote = await jupiterService.getQuote(
        tokenIn,
        tokenOut,
        amountIn,
        0, // No slippage to get raw impact
      );

      if (quote) {
        // priceImpactPct comes as string like "0.5" or "5.23"
        priceImpactPct = parseFloat(quote.priceImpactPct || "0");
        log.info("📊 Price Impact Analysis", {
          masterVault,
          priceImpactPct,
          amountIn,
        });

        // Calculate dynamic slippage: (impact × 100) + buffer
        // Example: 1.5% impact → 150 BPS + 50 buffer = 200 BPS (2%)
        copierSlippageBps = Math.round(priceImpactPct * 100) + SLIPPAGE_BUFFER_BPS;

        // Copy Guard: Block if impact exceeds threshold
        if (priceImpactPct > COPY_GUARD_THRESHOLD) {
          shouldSkipCopy = true;
          skipReason = `Price impact ${priceImpactPct.toFixed(2)}% exceeds ${COPY_GUARD_THRESHOLD}% threshold`;
          log.warn("🛑 COPY GUARD TRIGGERED", {
            masterVault,
            priceImpactPct: priceImpactPct.toFixed(2),
            threshold: COPY_GUARD_THRESHOLD,
            reason: skipReason,
          });
        }

        log.info("🛡️ Slippage Protection Calculated", {
          masterVault,
          copierSlippageBps,
          priceImpactPct: priceImpactPct.toFixed(2),
          shouldSkipCopy,
        });
      }
    } catch (error) {
      // Fallback to default slippage if Jupiter quote fails
      log.error("⚠️ Failed to get price impact, using default slippage", {
        error: error instanceof Error ? error.message : "Unknown error",
        masterVault,
      });
      copierSlippageBps = DEFAULT_SLIPPAGE_BPS;
    }

    // Store slippage metadata with the trade
    const slippageDecimal = new Decimal(copierSlippageBps).div(10000);

    await this.storeEvent(event);

    // DUAL-COLUMN ACCOUNTING
    // 1. Raw BigInt (Lamports)
    const amountInRaw = BigInt(amountIn);
    const amountOutRaw = BigInt(minAmountOut); // Calculate amountOutRaw

    // 2. Decimal (Human Readable) - Assuming 9 decimals for SOL (You should fetch actual token decimals)
    const amountInDecimal = new Decimal(amountIn).div(1_000_000_000);
    const amountOutDecimal = new Decimal(minAmountOut).div(1_000_000_000); // Calculate amountOutDecimal

    const masterVaultRecord = await prisma.masterExecutionVault.findUnique({
      where: { vaultPda: masterVault },
      select: { id: true },
    });

    // Increment totalTrades on the master vault
    if (masterVaultRecord) {
      await prisma.masterExecutionVault.update({
        where: { id: masterVaultRecord.id },
        data: {
          totalTrades: { increment: 1 },
          updatedAt: new Date(),
        },
      });
    }

    // Compute volumeUsd for protocol volume tracking
    // Convert oracle price from micro-USD to USD if available
    const oraclePriceDecimal = oraclePrice
      ? new Decimal(oraclePrice.toString()).div(1_000_000)
      : null;

    let volumeUsd = new Decimal(0);
    if (tokenIn === USDC_MINT) {
      volumeUsd = amountInDecimal;
    } else if (tokenOut === USDC_MINT) {
      volumeUsd = amountOutDecimal;
    } else if (tokenIn === SOL_MINT) {
      volumeUsd = amountInDecimal.mul(SOL_PRICE_USD);
    } else if (tokenOut === SOL_MINT) {
      volumeUsd = amountOutDecimal.mul(SOL_PRICE_USD);
    } else if (oraclePriceDecimal) {
      // TOKEN→TOKEN fallback: use oracle price (output token price in USD)
      volumeUsd = amountOutDecimal.mul(oraclePriceDecimal);
    }

    // Create the Trade Record with dynamic slippage
    await prisma.trade.create({
      data: {
        signature: signature,
        vaultPda: masterVault, // The master vault that executed it
        vaultType: VaultType.MASTER,
        masterExecutionVaultId: masterVaultRecord?.id,
        tokenIn: tokenIn,
        tokenOut: tokenOut,

        // critical: Storing both formats
        amountInRaw: amountInRaw,
        amountOutRaw: amountOutRaw, // Store amountOutRaw
        amountInDecimal: amountInDecimal, // Store amountInDecimal
        amountOutDecimal: amountOutDecimal, // Store amountOutDecimal
        slippage: slippageDecimal, // 🛡️ Dynamic slippage from price impact
        realizedProfitRaw: realizedProfit ? BigInt(realizedProfit) : null,
        volumeUsd: volumeUsd.gt(0) ? volumeUsd : null,
      },
    });

    // Notify Master
    await prisma.masterExecutionVault.findUnique({
      where: { vaultPda: masterVault },
      include: { user: true },
    });

    // Invalidate trade caches so new trades appear immediately
    await cachingService.invalidateTrades();

    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    // 🎯 TRIGGER COPY TRADING WITH SLIPPAGE PROTECTION
    // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

    if (shouldSkipCopy) {
      // Copy Guard blocked this trade - log but don't execute copiers
      log.warn("🛑 COPY GUARD BLOCKED", {
        masterVault,
        priceImpactPct: priceImpactPct.toFixed(2),
        threshold: COPY_GUARD_THRESHOLD,
        skipReason,
        copiersAffected: "ALL", // Would query actual count in production
      });
    } else {
      // Execute copy trades with dynamic slippage
      log.info("🚀 Executing Copy Trades with Dynamic Slippage", {
        masterVault,
        copierSlippageBps,
        priceImpactPct: priceImpactPct.toFixed(2),
        bufferBps: SLIPPAGE_BUFFER_BPS,
      });

      // TODO: In Production - Query copier vaults and execute with calculated slippage
      // const copiers = await prisma.copierVault.findMany({
      //   where: { masterVault: { vaultPda: masterVault } }
      // });
      // for (const copier of copiers) {
      //   await this.executeCopierTrade(copier, event.data, copierSlippageBps);
      // }
    }
  }

  /**
   * Handle a unified status change event for master and copier vaults.
   * This updates the pause status of the target vault and records
   * the status change event.
   */
  async handleStatusChange(event: VaultEvent) {
    const { isPaused, actionBy, vaultAddress, vaultType } = event.data;

    log.info("⚠️ Status Change Detected", {
      vaultAddress: vaultAddress,
      paused: event.data.isPaused,
      by: actionBy,
    });

    if (vaultType === "MASTER") {
      await prisma.masterExecutionVault.update({
        where: { vaultPda: event.vaultAddress },
        data: { isPaused: isPaused },
      });
    } else {
      await prisma.copierVault.update({
        where: { vaultPda: event.vaultAddress },
        data: { isPaused: isPaused },
      });
    }

    await this.storeEvent(event);
  }

  /**
   * Store a vault event for persistence and monitoring.
   * This ensures events are recorded once, serializing payloads
   * safely for database storage.
   */
  private async storeEvent(event: VaultEvent) {
    try {
      //. simple logging table for monitoring

      // For now, i'll use winston logger which can also be configured to
      // - write to files
      // - Send to external services (logRocket, Sentry)
      // - display in a simple admin dashboard

      const existingEvent = await prisma.vaultEvent.findUnique({
        where: { signature: event.signature },
      });

      if (existingEvent) {
        log.debug("Event already stored, skipping", {
          signature: event.signature,
        });
        return;
      }

      // Handle BigInt serialization for the JSON 'data' column
      const sanitizedData = JSON.parse(
        JSON.stringify(event.data, (key, value) =>
          typeof value === "bigint" ? value.toString() : value,
        ),
      );

      // store in database
      await prisma.vaultEvent.create({
        data: {
          type: event.type,
          vaultAddress: event.vaultAddress,
          signature: event.signature,
          data: sanitizedData,
          timestamp: event.timestamp,
          processed: true,
        },
      });

      log.info("📝 Event Stored in Database", {
        type: event.type,
        vaultAddress: event.vaultAddress,
        timestamp: event.timestamp,
        signature: event.signature,
      });
    } catch (error) {
      log.error("❌ Failed to store event in database", {
        error,
        event,
      });
    }
  }

  /**
   * Dispatch an incoming vault event to the appropriate handler.
   * This routes events by type, applies error handling, and logs
   * unknown or failed cases.
   */
  async handleEvent(event: VaultEvent) {
    try {
      switch (event.type) {
        case VaultEventType.VAULT_CREATED:
          await this.handleVaultCreated(event);
          break;
        case VaultEventType.DEPOSIT:
          await this.handleDeposit(event);
          break;
        case VaultEventType.WITHDRAWAL:
          await this.handleWithdrawal(event);
          break;
        case VaultEventType.TRADE_EXECUTED:
          await this.handleTradeExecuted(event);
          break;
        case VaultEventType.STATUS_CHANGED:
          log.info("⏸️ Vault Status Changed", event);
          await this.storeEvent(event);
          break;
        default:
          log.warn("Unknown event type", event);
      }
    } catch (error) {
      log.error("Error handling event", { error, event });
    }
  }

  /**
   * Get all stored events for a specific vault.
   * This returns events ordered from most recent to oldest
   * for the given vault address.
   */
  async getVaultEvents(vaultAddress: string) {
    return await prisma.vaultEvent.findMany({
      where: { vaultAddress },
      orderBy: { timestamp: "desc" },
    });
  }

  /**
   * Get a limited list of the most recent events across all vaults.
   * This provides a global event feed ordered from newest to oldest.
   */
  async getRecentEvents(limit: number = 100) {
    return await prisma.vaultEvent.findMany({
      orderBy: { timestamp: "desc" },
      take: limit,
    });
  }

  /**
   * Get all events that are marked as unprocessed.
   * This is intended for retry or background processing flows
   * that need pending events.
   */
  async getUnprocessedEvents() {
    return await prisma.vaultEvent.findMany({
      where: { processed: false },
      orderBy: { timestamp: "asc" },
    });
  }

  /**
   * Mark a specific event as processed.
   * This updates the event record so it is not returned as
   * pending in subsequent queries.
   */
  async markEventAsProcessed(signature: string) {
    await prisma.vaultEvent.update({
      where: { signature },
      data: { processed: true },
    });
  }
}

export default EventListenerService;
