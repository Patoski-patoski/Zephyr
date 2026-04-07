// backend/src/services/EventListenerService.ts

import { Connection, PublicKey } from "@solana/web3.js";
import { prisma } from "@zephyr/db";
import { VaultEventType, VaultType } from "@zephyr/db";
import { logger } from "@zephyr/core";
import { ohlcService } from "./OHLCService";

import { Decimal } from "@prisma/client/runtime/client";

const log = logger.child({ module: "EventListener" });

export interface VaultEvent {
  type: VaultEventType;
  vaultAddress: string;
  timestamp: Date;
  signature: string;
  data: Record<string, any>; // Raw data payload
}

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

    // Store event in database for monitoring dashboard
    await this.storeEvent(event);

    // Note: The actual creation of the Vault row in the DB
    // usually happens via the API when the user initiates the transaction.
    // This handler CONFIRMS it.

    if (event.data.vaultType === "MASTER") {
      await prisma.masterExecutionVault.update({
        where: { vaultPda: event.vaultAddress },
        data: {
          isPaused: true,
        },
      });
    } else {
      await prisma.copierVault.update({
        where: { vaultPda: event.vaultAddress },
        data: {
          isPaused: false, // Mark as active
          // We can also sync initial deposit here if included in the event
        },
      });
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

    // Update Copier Vault Balance
    // We use BigInt for Precision

    // update vault balance in database
    if (event.data && event.data.vaultType === "MASTER") {
      await prisma.masterExecutionVault.update({
        where: { vaultPda: event.vaultAddress.toString() },
        data: {
          // track deposit if needed
          updatedAt: new Date(),
        },
      });
    } else {
      await prisma.copierVault.update({
        where: { vaultPda: event.vaultAddress.toString() },
        data: {
          balance: BigInt(event.data.newBalance),
          updatedAt: new Date(),
        },
      });
    }

    await prisma.copierVault.update({
      where: { vaultPda: vaultAddress },
      data: {
        balance: BigInt(newBalance),
        totalDeposited: { increment: BigInt(amount) },
        updatedAt: new Date(),
        // Peak balance is handled by the contract, but we can sync it here if exposed
        peakBalance: BigInt(newBalance) > BigInt(0) ? BigInt(newBalance) : undefined,
      },
    });
  }

  /**
   * Handle a withdrawal event and reduce the tracked vault balance.
   * This logs the withdrawal, stores the event, and updates the
   * copier vault balance in the database.
   */
  public async handleWithdrawal(event: VaultEvent) {
    const { amount, newBalance, signature, withdrawer, vaultAddress, vaultType } = event.data;

    log.info("💸 Withdrawal Event Detected", {
      vaultAddress: vaultAddress,
      amount: amount,
      withdrawer: withdrawer,
      signature: signature,
    });

    await this.storeEvent(event);

    // update vault balance
    if (vaultType === "MASTER") {
      await prisma.masterExecutionVault.update({
        where: { vaultPda: vaultAddress },
        data: {
          updatedAt: new Date(),
        },
      });
    } else {
      await prisma.copierVault.update({
        where: { vaultPda: vaultAddress },
        data: {
          balance: BigInt(newBalance),
          updatedAt: new Date(),
        },
      });
    }
  }

  /**
   * Handle a trade execution event and record the trade for the master vault.
   * This creates an accounting entry for the trade in both raw and
   * decimal formats and emits logs for downstream copy trading.
   */

  public async handleTradeExecuted(event: VaultEvent) {
    const { tokenIn, tokenOut, amountIn, minAmountOut, masterVault, signature } = event.data;

    log.info("🔄 Trade Executed Event Detected", {
      masterVault: masterVault,
      tokenIn: tokenIn,
      tokenOut: tokenOut,
      amountIn: amountIn,
      minAmountOut: minAmountOut,
      signature: signature,
    });

    await this.storeEvent(event);

    // Update Master Vault updatedAt
    await prisma.masterExecutionVault.update({
      where: { vaultPda: masterVault },
      data: {
        updatedAt: new Date(),
      },
    });

    // DUAL-COLUMN ACCOUNTING
    // 1. Raw BigInt (Lamports)
    const amountInRaw = BigInt(amountIn);
    const amountOutRaw = BigInt(minAmountOut); // Calculate amountOutRaw

    // 2. Decimal (Human Readable) - Assuming 9 decimals for SOL (You should fetch actual token decimals)
    const amountInDecimal = new Decimal(amountIn).div(1_000_000_000);
    const amountOutDecimal = new Decimal(minAmountOut).div(1_000_000_000); // Calculate amountOutDecimal

    // Create the Trade Record
    const trade = await prisma.trade.create({
      data: {
        signature: signature,
        vaultPda: masterVault, // The master vault that executed it
        vaultType: VaultType.MASTER,
        tokenIn: tokenIn,
        tokenOut: tokenOut,

        // critical: Storing both formats
        amountInRaw: amountInRaw,
        amountOutRaw: amountOutRaw, // Store amountOutRaw
        amountInDecimal: amountInDecimal, // Store amountInDecimal
        amountOutDecimal: amountOutDecimal, // Store amountOutDecimal
        slippage: new Decimal(0), // Added default slippage
      },
    });

    // ── M4: Record OHLC data for charting ────────────────────────────────────
    //
    // For now we assume trades are SOL/USDC.
    // In production:
    //  1. Resolve pair from tokenIn/tokenOut mints
    //  2. Fetch real-time SOL price from Oracle (PriceService)
    
    // Price = out / in
    const price = amountInDecimal.gt(0) ? amountOutDecimal.div(amountInDecimal) : new Decimal(0);
    const SOL_PRICE_USD = new Decimal(150); // TODO: fetch from Oracle
    const volumeUsd = amountInDecimal.mul(SOL_PRICE_USD);

    await ohlcService.recordTrade({
      pair: "SOL/USDC",
      price,
      volumeUsd,
      timestamp: event.timestamp,
    }).catch(err => log.error("Failed to record OHLC", { err: err.message }));

    // 🎯 TRIGGER COPY TRADING (Milestone 2)
    // This is where you would push a job to a Redis queue
    // to trigger the Copy bots.
    log.info("🚀 Triggering Copy Bots for Master:", { masterVault });
    // For now, just log which copiers should execute this trade
    log.info("📊 This trade should be copied by all copiers of:", {
      masterVault: event.data.masterVault,
      // In M2: Query copier vaults and execute mirror trades
    });
    // this is where milestone 2 will trigger copy trades
    // for now, we just log it
    log.info("📊 Copiers listening to this master:", {
      masterVault: event.data.masterVault,
      // in M2, we'll query copier vaults here and execute mirror trades
    });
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
        data: { 
          isPaused: isPaused,
          updatedAt: new Date(),
        },
      });
    } else {
      await prisma.copierVault.update({
        where: { vaultPda: event.vaultAddress },
        data: { 
          isPaused: isPaused,
          updatedAt: new Date(),
        },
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
