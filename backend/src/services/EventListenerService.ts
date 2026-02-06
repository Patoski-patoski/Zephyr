// backend/src/services/EventListenerService.ts

import { Connection, PublicKey } from "@solana/web3.js";
import { prisma } from "../database/client";
import logger from "../config/logger";

const log = logger.child({ module: "EventListener" });

export enum VaultEventType {
  VAULT_CREATED = "VAULT_CREATED",
  DEPOSIT = "DEPOSIT",
  WITHDRAWAL = "WITHDRAWAL",
  TRADE_EXECUTED = "TRADE_EXECUTED",
  VAULT_PAUSED = "VAULT_PAUSED",
  VAULT_RESUMED = "VAULT_RESUMED",
}

export interface VaultEvent {
  type: VaultEventType;
  vaultAddress: PublicKey;
  timestamp: Date;
  signature: string;
  data: Record<string, any>;
}

class EventListenerService {
  private connection: Connection;
  private programId: PublicKey;

  constructor(connection: Connection, programId: PublicKey) {
    this.connection = connection;
    this.programId = programId;
  }

  /**
   * Process and log vault creation events
   */
  public async handleVaultCreated(event: VaultEvent) {
    log.info("🎉 Vault Created Event Detected", {
      vaultAddress: event.vaultAddress,
      signature: event.signature,
      data: event.data,
    });

    // Store event in database for monitoring dashboard
    await this.storeEvent(event);

    // We could trigger additional actions here:
    // - Send notification to master trader
    // - Update analytics
    // - Trigger sync
  }

  /**
   * Process and log deposit
   */
  public async handleDeposit(event: VaultEvent) {
    log.info("💰 Deposit Event Detected", {
      vaultAddress: event.vaultAddress,
      amount: event.data.amount,
      signature: event.signature,
    });

    await this.storeEvent(event);

    // update vault balance in database
    if (event.data && event.data.VaultType === "master") {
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
          balance: event.data.newBalance,
          updatedAt: new Date(),
        },
      });
    }
  }

  /**
   * Process and log withdrawal events
   */
  public async handleWithdrawal(event: VaultEvent) {
    log.info("💸 Withdrawal Event Detected", {
      vaultAddress: event.vaultAddress,
      amount: event.data.amount,
      signature: event.signature,
    });

    await this.storeEvent(event);

    // update vault balance
    if (event.data.VaultType === "copier") {
      await prisma.copierVault.update({
        where: { vaultPda: event.vaultAddress.toString() },
        data: {
          balance: event.data.newBalance,
          updatedAt: new Date(),
        },
      });
    }
  }

  /**
   * Process and log trade execution events
   * This is critical for milestone 2
   */

  public async handleTradeExecuted(event: VaultEvent) {
    log.info("🔄 Trade Executed Event Detected", {
      masterVault: event.data.masterVault,
      tokenIn: event.data.tokenIn,
      tokenOut: event.data.tokenOut,
      amountIn: event.data.amountIn,
      signature: event.signature,
    });

    await this.storeEvent(event);

    // this is where milestone 2 will trigger copy trades
    // for now, we just log it
    log.info("📊 Copiers listening to this master:", {
      masterVault: event.data.masterVault,
      // in M2, we'll query copier vaults here and execute mirror trades
    });
  }

  /**
   * Store event in database for monitoring dashboard
   */
  private async storeEvent(event: VaultEvent) {
    //. simple logging table for monitoring
    // I may eventuallycreate a VaultEvent table in the schema if i want persistence

    // For now, i'll use winston logger which can also be configured to
    // - write to files
    // - Send to external services (logRocket, Sentry)
    // - display in a simple admin dashboard

    log.info("📝 Event Stored", {
      type: event.type,
      vaultAddress: event.vaultAddress,
      timestamp: event.timestamp,
      signature: event.signature,
    });

    await prisma.vaultEvent.create({
      data: {
        type: event.type,
        vaultAddress: event.vaultAddress.toBase58(),
        signature: event.signature,
        data: event.data,
        timestamp: event.timestamp,
      },
    });
  }

  /**
   * Main event dispatcher
   */
  async handleEvent(event: VaultEvent) {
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
      case VaultEventType.VAULT_PAUSED:
        log.info("⏸️ Vault Paused", event);
        await this.storeEvent(event);
        break;
      case VaultEventType.VAULT_RESUMED:
        log.info("▶️ Vault Resumed", event);
        await this.storeEvent(event);
        break;
      default:
        log.warn("Unknown event type", event);
    }
  }
}

export default EventListenerService;
