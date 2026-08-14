// backend/src/services/EventListenerService.ts

import { Connection, PublicKey } from "@solana/web3.js";
import { prisma } from "@zephyr/db";
import {
  VaultEventType,
  VaultType,
  TradeStatus,
  TradeType as TradeTypeDb,
  PositionStateDb,
  NotificationType,
} from "@zephyr/db";
import { logger, getTokenMetadata } from "@zephyr/core";
import { ohlcService } from "./OHLCService";

import { Decimal } from "@prisma/client/runtime/client";

const log = logger.child({ module: "EventListener" });

const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SOL_PRICE_USD = new Decimal(150); // TODO: fetch from real-time price service
// Internal backend for cache invalidation
const INTERNAL_KEY = process.env.INTERNAL_API_KEY || "";
const BACKEND_INTERNAL_URL = (
  process.env.BACKEND_INTERNAL_URL || "http://localhost:3002"
).replace("localhost", "127.0.0.1");

/**
 * Coerce an Anchor-decoded enum variant into the Prisma `TradeType`
 */
function coerceTradeTypeDb(raw: unknown): TradeTypeDb {
  if (raw == null) return TradeTypeDb.BUY;
  if (typeof raw === "string") {
    const upper = raw.toUpperCase();
    if (upper === "BUY") return TradeTypeDb.BUY;
    if (upper === "SELL") return TradeTypeDb.SELL;
    if (upper === "PARTIAL_SELL" || upper === "PARTIALSELL")
      return TradeTypeDb.PARTIAL_SELL;
  }
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if ("buy" in obj) return TradeTypeDb.BUY;
    if ("sell" in obj) return TradeTypeDb.SELL;
    if ("partialSell" in obj || "partial_sell" in obj)
      return TradeTypeDb.PARTIAL_SELL;
  }
  return TradeTypeDb.BUY;
}

/**
 * Coerce an Anchor-decoded enum variant into the Prisma `PositionStateDb`
 * Falls back to the trade direction when the slot state isn't provided
 */
function coercePositionStateDb(
  raw: unknown,
  tradeType: TradeTypeDb,
): PositionStateDb {
  if (raw == null) {
    return tradeType === TradeTypeDb.SELL
      ? PositionStateDb.CLOSED
      : PositionStateDb.OPEN;
  }
  if (typeof raw === "string") {
    const upper = raw.toUpperCase();
    if (upper === "OPEN") return PositionStateDb.OPEN;
    if (upper === "CLOSED") return PositionStateDb.CLOSED;
    if (upper === "PARTIAL_CLOSED" || upper === "PARTIALCLOSED")
      return PositionStateDb.PARTIAL_CLOSED;
  }
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if ("open" in obj) return PositionStateDb.OPEN;
    if ("closed" in obj) return PositionStateDb.CLOSED;
    if ("partialClosed" in obj || "partial_closed" in obj)
      return PositionStateDb.PARTIAL_CLOSED;
  }
  return tradeType === TradeTypeDb.SELL
    ? PositionStateDb.CLOSED
    : PositionStateDb.OPEN;
}

/**
 * Convert the on-chain oracle_price field (u64 micro-USD) to BigInt for
 * the Position.entry_price column. Accepts string | number | bigint | null
 */
function oraclePriceRawToBigInt(raw: unknown): bigint {
  if (raw == null) return 0n;
  return parseBigInt(raw as string | number | bigint);
}

/**
 * Safely parse a string to BigInt, handling both decimal and hex formats
 * Anchor event coder returns u64/u128 as hex strings via BN.toString()
 */
function parseBigInt(value: string | number | bigint): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return BigInt(Math.floor(value));
  try {
    return BigInt(value);
  } catch {
    return BigInt(`0x${value}`);
  }
}

/**
 * Helper to check if a user wants a specific notification type
 * Reads the boolean preference columns stored on the User model
 */
async function userWantsNotification(
  userId: string,
  type: NotificationType,
): Promise<boolean> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        notifyTradeExecution: true,
        notifyVaultActivity: true,
        notifyCopyTrading: true,
      },
    });

    if (!user) return true; // default: send

    const prefMap: Record<NotificationType, keyof typeof user> = {
      [NotificationType.DEPOSIT]: "notifyVaultActivity",
      [NotificationType.DEPOSIT_MASTER]: "notifyVaultActivity",
      [NotificationType.WITHDRAWAL]: "notifyVaultActivity",
      [NotificationType.VAULT_CREATED]: "notifyVaultActivity",
      [NotificationType.STATUS_CHANGED]: "notifyVaultActivity",
      [NotificationType.TRADE_EXECUTED]: "notifyTradeExecution",
      [NotificationType.TRADE_MIRRORED]: "notifyTradeExecution",
      [NotificationType.FEE_COLLECTED]: "notifyTradeExecution",
      [NotificationType.FEE_CLAIMED]: "notifyTradeExecution",
      [NotificationType.NEW_FOLLOWER]: "notifyCopyTrading",
    };

    const prefKey = prefMap[type];
    if (!prefKey) return true;

    return user[prefKey] ?? true;
  } catch (err) {
    log.warn("Failed to check notification preferences", {
      userId,
      error: err,
    });
    return true; // fail open
  }
}

/**
 * Create a notification for a user (if they have the preference enabled)
 */
async function createNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  data?: Record<string, unknown>;
}) {
  try {
    const wants = await userWantsNotification(params.userId, params.type);
    if (!wants) {
      log.debug("Notification skipped due to user preferences", {
        userId: params.userId,
        type: params.type,
      });
      return;
    }

    await prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type,
        title: params.title,
        message: params.message,
        data: params.data || null,
      },
    });

    log.info("Notification created", {
      userId: params.userId,
      type: params.type,
    });
  } catch (err) {
    log.error("Failed to create notification", { error: err, params });
  }
}

export interface VaultEvent {
  type: VaultEventType;
  vaultAddress: string;
  timestamp: Date;
  signature: string;
  data: Record<string, any>; // Raw data payload
}

/**
 * EventListenerService listens to on-chain vault events and
 * synchronizes them into the database
 * It centralizes event handling, logging, and persistence for
 * vault lifecycle, balance, trade, and status changes
 */
class EventListenerService {
  private connection: Connection;
  private programId: PublicKey;

  /**
   * Create a new EventListenerService bound to a Solana connection and program
   * It uses the provided connection and program identifier to interpret and
   * handle incoming events
   */
  constructor(connection: Connection, programId: PublicKey) {
    this.connection = connection;
    this.programId = programId;
  }

  public getConnection(): Connection {
    return this.connection;
  }

  /**
   * Calculate total SOL balance (Native + Wrapped) for a vault PDA
   */
  public async getVaultTotalSolBalance(vaultPda: string): Promise<bigint> {
    try {
      const pubkey = new PublicKey(vaultPda);
      const WSOL_MINT = new PublicKey(
        "So11111111111111111111111111111111111111112",
      );
      const TOKEN_PROGRAM_ID = new PublicKey(
        "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
      );

      // 1. Native balance
      const nativeLamports = await this.connection.getBalance(pubkey);

      // 2. Wrapped SOL balance
      const wsolAta = PublicKey.findProgramAddressSync(
        [pubkey.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), WSOL_MINT.toBuffer()],
        new PublicKey("ATokenGPvbdQxrXGB2lxX2E2fQ89L26qx4VGJ7u7pkH"),
      )[0];

      let wsolLamports = 0n;
      try {
        const info = await this.connection.getTokenAccountBalance(wsolAta);
        wsolLamports = BigInt(info.value.amount);
      } catch {
        // ATA does not exist — treat as 0
      }

      return BigInt(nativeLamports) + wsolLamports;
    } catch (err: any) {
      log.warn("Failed to get total SOL balance for vault", {
        vaultPda,
        error: err.message,
      });
      return 0n;
    }
  }

  /**
   * Handle a vault creation event and confirm its activation in the database
   * This logs the creation, persists the event,
   * and marks the corresponding vault as active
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
                displayName: `User_${masterWallet.slice(0, 5)}`,
                avatar: `https://api.dicebear.com/7.x/avataaars/svg?seed=${masterWallet}`,
              },
            },
          },
        },
      });
    } else {
      const copierWallet = event.data.copierWallet as string;
      const masterVaultPda = (event.data.masterVaultPda ??
        event.data.masterVault) as string;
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
                  displayName: `User_${copierWallet.slice(0, 5)}`,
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

    // Create notification for vault creation
    if (event.data.vaultType === "MASTER") {
      const masterWallet = event.data.masterWallet as string;
      const user = await prisma.user.findUnique({
        where: { walletAddress: masterWallet },
        select: { id: true },
      });
      if (user) {
        await createNotification({
          userId: user.id,
          type: NotificationType.DEPOSIT, // Using DEPOSIT as closest match; consider adding VAULT_CREATED to enum
          title: "Vault Created",
          message: `Your master vault has been created successfully.`,
          data: { vaultAddress: event.vaultAddress, vaultType: "MASTER" },
        });
      }
    }
  }

  /**
   * Handle a deposit event and update vault balances accordingly
   * This logs the deposit, records the event, and adjusts copier
   * or master vault balances in the database
   */
  public async handleDeposit(event: VaultEvent) {
    const {
      vaultAddress: dataVaultAddress,
      amount,
      newBalance,
      signature,
      depositor,
    } = event.data;

    log.info("💰 Deposit Event Detected", {
      vaultAddress: event.vaultAddress,
      dataVaultAddress,
      amount: amount,
      depositor: depositor,
      signature: signature,
      eventType: event.type,
    });

    await this.storeEvent(event);

    // Determine vault type by checking database
    const copierVault = await prisma.copierVault.findUnique({
      where: { vaultPda: event.vaultAddress },
      select: { id: true },
    });

    if (copierVault) {
      // Copier vault - update balance
      const newBalanceBig = parseBigInt(newBalance);
      const amountBig = parseBigInt(amount);
      await prisma.copierVault.update({
        where: { vaultPda: event.vaultAddress },
        data: {
          balance: newBalanceBig,
          totalDeposited: { increment: amountBig },
          updatedAt: new Date(),
          peakBalance: newBalanceBig > 0n ? newBalanceBig : undefined,
        },
      });

      // Get copier user and create notification
      const copierVaultWithUser = await prisma.copierVault.findUnique({
        where: { vaultPda: event.vaultAddress },
        select: {
          copier: { select: { id: true } },
          masterExecutionVaultPda: true,
        },
      });
      if (copierVaultWithUser) {
        const amountNum = Number(amountBig) / 1e9;
        await createNotification({
          userId: copierVaultWithUser.copier.id,
          type: NotificationType.DEPOSIT,
          title: "Deposit Confirmed",
          message: `Deposited ${amountNum.toFixed(4)} SOL to your copier vault.`,
          data: {
            vaultAddress: event.vaultAddress,
            amount,
            newBalance,
            signature,
          },
        });
      }
    } else {
      // Master vault - update balance and totalDeposits
      const newBalanceBig = parseBigInt(newBalance);
      const amountBig = parseBigInt(amount);
      await prisma.masterExecutionVault.update({
        where: { vaultPda: event.vaultAddress },
        data: {
          balance: newBalanceBig,
          totalDeposits: { increment: amountBig },
          updatedAt: new Date(),
        },
      });

      // Get master user and create notification
      const masterVaultWithUser = await prisma.masterExecutionVault.findUnique({
        where: { vaultPda: event.vaultAddress },
        select: { user: { select: { id: true } } },
      });
      if (masterVaultWithUser) {
        const amountNum = Number(parseBigInt(amount)) / 1e9;
        await createNotification({
          userId: masterVaultWithUser.user.id,
          type: NotificationType.DEPOSIT,
          title: "Deposit Received",
          message: `Received ${amountNum.toFixed(4)} SOL deposit to your master vault.`,
          data: {
            vaultAddress: event.vaultAddress,
            amount,
            newBalance: newBalance || amount,
            signature,
          },
        });
      }
    }
  }

  /**
   * Handle a withdrawal event and reduce the tracked vault balance
   * This logs the withdrawal, stores the event, and updates the
   * copier vault balance in the database
   */
  public async handleWithdrawal(event: VaultEvent) {
    const {
      amount,
      newBalance,
      signature,
      withdrawer,
      vaultAddress: dataVaultAddress,
      vaultType,
    } = event.data;

    log.info("💸 Withdrawal Event Detected", {
      vaultAddress: event.vaultAddress,
      dataVaultAddress,
      amount: amount,
      withdrawer: withdrawer,
      signature: signature,
      eventType: event.type,
    });

    await this.storeEvent(event);

    // update vault balance
    if (vaultType === "MASTER") {
      await prisma.masterExecutionVault.update({
        where: { vaultPda: event.vaultAddress },
        data: {
          balance: parseBigInt(newBalance),
          updatedAt: new Date(),
        },
      });

      // Get master user and create notification
      const masterVaultWithUser = await prisma.masterExecutionVault.findUnique({
        where: { vaultPda: event.vaultAddress },
        select: { user: { select: { id: true } } },
      });
      if (masterVaultWithUser) {
        const amountNum = Number(parseBigInt(amount)) / 1e9;
        await createNotification({
          userId: masterVaultWithUser.user.id,
          type: NotificationType.WITHDRAWAL,
          title: "Withdrawal Completed",
          message: `Withdrew ${amountNum.toFixed(4)} SOL from your master vault.`,
          data: {
            vaultAddress: event.vaultAddress,
            amount,
            newBalance,
            signature,
          },
        });
      }
    } else {
      await prisma.copierVault.update({
        where: { vaultPda: event.vaultAddress },
        data: {
          balance: parseBigInt(newBalance),
          updatedAt: new Date(),
        },
      });

      // Get copier user and create notification
      const copierVaultWithUser = await prisma.copierVault.findUnique({
        where: { vaultPda: event.vaultAddress },
        select: { copier: { select: { id: true } } },
      });
      if (copierVaultWithUser) {
        const amountNum = Number(parseBigInt(amount)) / 1e9;
        await createNotification({
          userId: copierVaultWithUser.copier.id,
          type: NotificationType.WITHDRAWAL,
          title: "Withdrawal Completed",
          message: `Withdrew ${amountNum.toFixed(4)} SOL from your copier vault.`,
          data: {
            vaultAddress: event.vaultAddress,
            amount,
            newBalance,
            signature,
          },
        });
      }
    }
  }

  /**
   * Handle a trade execution event and record the trade for the master vault
   * This creates an accounting entry for the trade in both raw and
   * decimal formats and emits logs for downstream copy trading
   */

  public async handleTradeExecuted(event: VaultEvent) {
    const {
      tokenIn,
      tokenOut,
      amountIn,
      minAmountOut,
      masterVault,
      vaultAddress,
      oraclePrice,
      tradeType: tradeTypeRaw,
      assetMint: assetMintRaw,
      positionId: positionIdRaw,
      positionState: positionStateRaw,
      positionSize: positionSizeRaw,
      realizedProfit: realizedProfitRaw,
    } = event.data as typeof event.data & {
      tradeType?: unknown;
      assetMint?: unknown;
      positionId?: unknown;
      positionState?: unknown;
      positionSize?: unknown;
      realizedProfit?: unknown;
    };
    const signature = event.signature;

    log.info("🔄 Trade Executed Event Detected", {
      vaultAddress: event.vaultAddress,
      dataVaultAddress: vaultAddress,
      masterVault: masterVault,
      tokenIn: tokenIn,
      tokenOut: tokenOut,
      amountIn: amountIn,
      minAmountOut: minAmountOut,
      signature: signature,
      eventType: event.type,
    });

    const isNewEvent = await this.storeEvent(event);
    if (!isNewEvent) {
      log.debug("Duplicate event — skipping trade/position processing", {
        vaultAddress: event.vaultAddress,
        signature,
      });
      return;
    }

    // Look up the master execution vault to get its ID (for relation)
    const masterVaultRecord = await prisma.masterExecutionVault.findUnique({
      where: { vaultPda: masterVault },
      select: { id: true, masterWallet: true, user: { select: { id: true } } },
    });

    if (!masterVaultRecord) {
      log.error("❌ Master execution vault not found for trade", {
        vaultPda: masterVault,
        signature,
      });
      return;
    }

    log.debug("Found master vault record", {
      masterVaultId: masterVaultRecord.id,
    });

    // Update Master Vault updatedAt and increment totalTrades, and refresh balance (including wSOL)
    const currentBalance = await this.getVaultTotalSolBalance(masterVault);
    await prisma.masterExecutionVault.update({
      where: { vaultPda: masterVault },
      data: {
        updatedAt: new Date(),
        totalTrades: { increment: 1 },
        balance: currentBalance,
      },
    });

    // DUAL-COLUMN ACCOUNTING
    // 1. Raw BigInt (Lamports)
    const amountInRaw = parseBigInt(amountIn);
    const amountOutRaw = parseBigInt(minAmountOut);

    // 2. Resolve token metadata dynamically
    const [metaIn, metaOut] = await Promise.all([
      getTokenMetadata(this.connection, tokenIn),
      getTokenMetadata(this.connection, tokenOut),
    ]);

    log.debug("Token metadata resolved", {
      in: `${metaIn.symbol} (${metaIn.decimals} dec)`,
      out: `${metaOut.symbol} (${metaOut.decimals} dec)`,
    });

    const amountInDecimal = new Decimal(parseBigInt(amountIn).toString()).div(
      Math.pow(10, metaIn.decimals),
    );
    const amountOutDecimal = new Decimal(
      parseBigInt(minAmountOut).toString(),
    ).div(Math.pow(10, metaOut.decimals));

    // Convert oracle price from micro-USD (u64 * 1_000_000) to Decimal USD
    const oraclePriceDecimal = oraclePrice
      ? new Decimal(oraclePrice.toString()).div(1_000_000)
      : null;

    log.debug("Decimals calculated", {
      in: amountInDecimal.toString(),
      out: amountOutDecimal.toString(),
      oraclePrice: oraclePriceDecimal?.toString() ?? null,
    });

    // Multi-position migration: derive the asset_mint this trade affects
    const tradeType = coerceTradeTypeDb(tradeTypeRaw);
    const assetMint =
      (typeof assetMintRaw === "string" && assetMintRaw) ||
      (tradeType === TradeTypeDb.BUY ? tokenOut : tokenIn);

    // Create the Trade Record (idempotent - use upsert to handle duplicates)
    try {
      log.debug("Attempting Trade upsert", {
        signature,
        assetMint,
        amountInDecimal: amountInDecimal.toString(),
        amountOutDecimal: amountOutDecimal.toString(),
        tradeType,
      });

      const realizedProfit = parseBigInt(
        (realizedProfitRaw ?? "0") as string | number | bigint,
      );

      // Compute volumeUsd for protocol volume tracking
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

      await prisma.trade.upsert({
        where: { signature },
        create: {
          signature: signature,
          vaultPda: masterVault,
          vaultType: VaultType.MASTER,
          masterExecutionVaultId: masterVaultRecord.id,
          tokenIn: tokenIn,
          tokenOut: tokenOut,
          tokenInSymbol: metaIn.symbol,
          tokenOutSymbol: metaOut.symbol,
          tradeType,
          assetMint,

          amountInRaw: amountInRaw,
          amountOutRaw: amountOutRaw,
          amountInDecimal: amountInDecimal,
          amountOutDecimal: amountOutDecimal,
          slippage: new Decimal(0),
          oraclePrice: oraclePriceDecimal,
          status: TradeStatus.CONFIRMED,
          executedAt: event.timestamp || new Date(),
          realizedProfitRaw: realizedProfit,
          volumeUsd: volumeUsd.gt(0) ? volumeUsd : null,
        },
        update: {
          masterExecutionVaultId: masterVaultRecord.id,
          amountInRaw: amountInRaw,
          amountOutRaw: amountOutRaw,
          amountInDecimal: amountInDecimal,
          amountOutDecimal: amountOutDecimal,
          vaultPda: masterVault,
          tokenIn: tokenIn,
          tokenOut: tokenOut,
          tokenInSymbol: metaIn.symbol,
          tokenOutSymbol: metaOut.symbol,
          tradeType,
          assetMint,
          oraclePrice: oraclePriceDecimal,
          status: TradeStatus.CONFIRMED,
          realizedProfitRaw: realizedProfit,
          volumeUsd: volumeUsd.gt(0) ? volumeUsd : null,
        },
      });
      log.info("✅ Trade record upserted successfully", { signature });

      // Notify backend to invalidate trade caches so frontend 'recent trades' refreshes immediately
      try {
        const invalidateUrl = `${BACKEND_INTERNAL_URL}/internal/cache/invalidate/trades`;
        const resp = await fetch(invalidateUrl, {
          method: "POST",
          headers: { "x-internal-key": INTERNAL_KEY },
        });
        if (!resp.ok) {
          log.warn("Backend invalidate trades request failed", {
            status: resp.status,
            statusText: resp.statusText,
          });
        } else {
          log.info("Backend trade cache invalidation requested successfully");
        }
      } catch (e: any) {
        log.warn("Failed to call backend invalidate endpoint", {
          error: e?.message,
        });
      }
    } catch (err: any) {
      log.error("❌ Failed to upsert trade record", {
        signature,
        error: err.message,
      });
      throw err;
    }

    // Multi-position migration: upsert the Position row for the affected
    // asset slot. The on-chain TradeExecutedEvent carries the slot's
    // post-state (position_id, state, size, realized_profit), so we trust
    // those values here
    if (assetMint) {
      try {
        const positionId = parseBigInt(
          (positionIdRaw ?? "0") as string | number | bigint,
        );
        const size = parseBigInt(
          (positionSizeRaw ?? "0") as string | number | bigint,
        );
        const realizedProfit = parseBigInt(
          (realizedProfitRaw ?? "0") as string | number | bigint,
        );
        const state = coercePositionStateDb(positionStateRaw, tradeType);
        await prisma.position.upsert({
          where: {
            vault_pda_vault_type_asset_mint: {
              vaultPda: masterVault,
              vaultType: VaultType.MASTER,
              assetMint,
            },
          },
          create: {
            vaultPda: masterVault,
            vaultType: VaultType.MASTER,
            assetMint,
            positionId,
            state,
            entryPrice: oraclePriceRawToBigInt(oraclePrice),
            size,
            realizedProfit,
            openedAt: state === "OPEN" ? event.timestamp || new Date() : null,
            masterExecutionVaultId: masterVaultRecord.id,
          },
          update: {
            positionId,
            state,
            size,
            realizedProfit,
            lastUpdated: new Date(),
          },
        });
        log.debug("✅ Position slot upserted", {
          masterVault,
          assetMint,
          state,
        });
      } catch (err: any) {
        log.error("❌ Failed to upsert position", {
          masterVault,
          assetMint,
          error: err.message,
        });
      }
    }

    // ── M4: Record OHLC data for charting ────────────────────────────────────

    // 1. Resolve pair name and symbols
    const symbolIn = metaIn.symbol;
    const symbolOut = metaOut.symbol;

    // Standardize pair naming (e.g. BTC/USDC instead of USDC/BTC)
    let pair = `${symbolOut}/${symbolIn}`;
    let price = amountInDecimal.gt(0)
      ? amountOutDecimal.div(amountInDecimal)
      : new Decimal(0);

    // If it's a "Sell" (e.g. TOKEN -> USDC), the price of the token is amountOut / amountIn
    // If it's a "Buy" (e.g. USDC -> TOKEN), the price of the token is amountIn / amountOut
    if (tokenOut === USDC_MINT || tokenOut === SOL_MINT) {
      // Selling token for base asset
      pair = `${symbolIn}/${symbolOut}`;
      price = amountInDecimal.gt(0)
        ? amountOutDecimal.div(amountInDecimal)
        : new Decimal(0);
    } else if (tokenIn === USDC_MINT || tokenIn === SOL_MINT) {
      // Buying token with base asset
      pair = `${symbolOut}/${symbolIn}`;
      price = amountOutDecimal.gt(0)
        ? amountInDecimal.div(amountOutDecimal)
        : new Decimal(0);
    }

    // 2. Calculate volume in USD
    let volumeUsd = new Decimal(0);
    if (tokenIn === USDC_MINT) {
      volumeUsd = amountInDecimal;
    } else if (tokenOut === USDC_MINT) {
      volumeUsd = amountOutDecimal;
    } else {
      // Fallback: estimate via SOL price if one side is SOL
      if (tokenIn === SOL_MINT) {
        volumeUsd = amountInDecimal.mul(SOL_PRICE_USD);
      } else if (tokenOut === SOL_MINT) {
        volumeUsd = amountOutDecimal.mul(SOL_PRICE_USD);
      }
    }

    log.info("Indexing OHLC candle", {
      pair,
      price: price.toString(),
      volumeUsd: volumeUsd.toString(),
    });

    await ohlcService
      .recordTrade({
        pair,
        price,
        volumeUsd,
        timestamp: event.timestamp,
      })
      .catch((err) => log.error("Failed to record OHLC", { err: err.message }));

    // Copy trading fan-out is handled by ObserverPatternIndexer which subscribes
    // to the same TradeExecutedEvent via program.addEventListener and calls
    // mirror_trade on-chain for each active copier vault
    const activeCopiers = await prisma.copierVault.count({
      where: {
        masterExecutionVaultPda: masterVault,
        isPaused: false,
        copyActive: true,
      },
    });
    log.info("Trade indexed successfully", {
      masterVault,
      activeCopiers,
      note:
        activeCopiers > 0
          ? "ObserverPatternIndexer will fan-out mirror_trade for each copier"
          : "No active copiers — nothing to mirror",
      signature,
    });

    // Create notification for master trader
    if (masterVaultRecord) {
      const tokenOutSymbol = metaOut.symbol || "TOKEN";
      const amountInNum = Number(amountInRaw) / 1e9;
      const amountOutNum = Number(amountOutRaw) / 1e6;
      await createNotification({
        userId: masterVaultRecord.user.id,
        type: NotificationType.TRADE_EXECUTED,
        title: "Trade Executed",
        message: `Swapped ${amountInNum.toFixed(4)} ${metaIn.symbol} for ${amountOutNum.toFixed(4)} ${tokenOutSymbol}.`,
        data: {
          vaultAddress: masterVault,
          signature,
          tokenIn,
          tokenOut,
          amountIn,
          amountOut: minAmountOut,
        },
      });
    }

    // Create notifications for copiers (followers)
    const copiers = await prisma.copierVault.findMany({
      where: {
        masterExecutionVaultPda: masterVault,
        isPaused: false,
        copyActive: true,
      },
      select: { copier: { select: { id: true } }, vaultPda: true },
    });

    for (const copier of copiers) {
      await createNotification({
        userId: copier.copier.id,
        type: NotificationType.TRADE_EXECUTED,
        title: "Trade Mirrored",
        message: `Master's trade was mirrored to your copier vault.`,
        data: {
          vaultAddress: copier.vaultPda,
          signature,
          tokenIn,
          tokenOut,
          masterVault,
        },
      });
    }
  }

  /**
   * Handle a unified status change event for master and copier vaults
   * This updates the pause status of the target vault and records
   * the status change event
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
   * Store a vault event for persistence and monitoring
   * This ensures events are recorded once, serializing payloads
   * safely for database storage
   */
  public async storeEvent(event: VaultEvent): Promise<boolean> {
    try {
      if (!event.vaultAddress) {
        log.error("❌ Cannot store event: missing vaultAddress", { event });
        return false;
      }

      // Deduplicate on (signature + vaultAddress + type) so that two different
      // events emitted in the same transaction (e.g. jupiterSwapEvent and
      // tradeExecutedEvent) are both persisted even though they share a signature
      if (event.signature) {
        const existingEvent = await prisma.vaultEvent.findFirst({
          where: {
            signature: event.signature,
            vaultAddress: event.vaultAddress,
            type: event.type,
          },
          select: { id: true },
        });

        if (existingEvent) {
          log.debug("Event already stored, skipping", {
            signature: event.signature,
            vaultAddress: event.vaultAddress,
            type: event.type,
          });
          return false;
        }
      }

      // Handle BigInt serialization for the JSON 'data' column
      const sanitizedData = JSON.parse(
        JSON.stringify(event.data, (key, value) =>
          typeof value === "bigint" ? value.toString() : value,
        ),
      );

      // If a row with this exact signature already exists for a *different*
      // vault/type pair, store this event with a null signature to avoid the
      // unique-signature constraint violation while still preserving the record
      let signatureToStore: string | null = event.signature;
      if (event.signature) {
        const sigConflict = await prisma.vaultEvent.findFirst({
          where: {
            signature: event.signature,
            vaultAddress: { not: event.vaultAddress },
            // Only treat it as a conflict when the *same type* already exists
            // on a different vault. Cross-type events in the same tx (e.g.
            // TRADE_EXECUTED on the master + TRADE_MIRRORED on the copier)
            // share a signature legitimately and should each keep it.
            type: event.type,
          },
          select: { id: true },
        });
        if (sigConflict) {
          signatureToStore = null;
        }
      }

      const created = await prisma.vaultEvent.create({
        data: {
          type: event.type,
          vaultAddress: event.vaultAddress,
          signature: signatureToStore,
          data: sanitizedData,
          timestamp: event.timestamp,
          processed: true,
        },
      });

      log.info("📝 Event Stored in Database", {
        eventId: created.id,
        type: event.type,
        vaultAddress: event.vaultAddress,
        timestamp: event.timestamp,
        signature: event.signature,
      });
      return true;
    } catch (error) {
      log.error("❌ Failed to store event in database", {
        error: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined,
        event: {
          type: event.type,
          vaultAddress: event.vaultAddress,
          signature: event.signature,
          timestamp: event.timestamp,
        },
      });
      return false;
    }
  }

  /**
   * Dispatch an incoming vault event to the appropriate handler
   * This routes events by type, applies error handling, and logs
   * unknown or failed cases
   */
  async handleEvent(event: VaultEvent) {
    try {
      switch (event.type) {
        case VaultEventType.VAULT_CREATED:
          await this.handleVaultCreated(event);
          break;
        case VaultEventType.DEPOSIT:
        case VaultEventType.DEPOSIT_MASTER:
          await this.handleDeposit(event);
          break;
        case VaultEventType.WITHDRAWAL:
          await this.handleWithdrawal(event);
          break;
        case VaultEventType.TRADE_EXECUTED:
          await this.handleTradeExecuted(event);
          break;
        case VaultEventType.TRADE_MIRRORED: {
          log.info("📝 Trade Mirrored", {
            vaultAddress: event.vaultAddress,
            signature: event.signature,
          });

          // Persist the vault activity row (what the Portfolio page reads).
          await this.storeEvent(event);

          // ── Full mirror-trade DB work ────────────────────────────────────
          // Reconstruct the fields from VaultEvent.data (serialised by
          // IndexerService from the Anchor-decoded TradeMirroredEvent).
          const d = event.data as Record<string, unknown>;
          const copierVaultPda = event.vaultAddress;
          const masterVaultPda =
            (d.masterVault as string) ??
            (d.master_vault as string) ??
            "";
          const assetMint =
            (d.assetMint as string) ??
            (d.asset_mint as string) ??
            "";
          const tradeType = coerceTradeTypeDb(d.tradeType ?? d.trade_type);
          const isBuy = tradeType === TradeTypeDb.BUY;
          const tokenIn  = isBuy ? SOL_MINT : assetMint;
          const tokenOut = isBuy ? assetMint : SOL_MINT;

          const amountInRawStr =
            (d.copierAmount as string) ??
            (d.copier_amount as string) ??
            "0";
          const amountOutRawStr =
            (d.filledAmount as string) ??
            (d.filled_amount as string) ??
            "0";
          const amountInRaw  = BigInt(amountInRawStr);
          const amountOutRaw = BigInt(amountOutRawStr);
          const amountInDecimal  = new Decimal(amountInRawStr).div(1_000_000_000);
          const amountOutDecimal = new Decimal(amountOutRawStr).div(1_000_000_000);
          const slippage = new Decimal(
            (d.slippageBps as number | string) ?? 0
          ).div(10_000);
          const fullyExecuted = !!(d.fullyExecuted ?? d.fully_executed);
          const positionIdStr =
            (d.masterPositionId as string) ??
            (d.master_position_id as string) ??
            "0";

          // Find the correlated master trade row.
          const masterTrade = await prisma.trade.findFirst({
            where: {
              vaultPda: masterVaultPda,
              vaultType: VaultType.MASTER,
              assetMint,
              positionId: BigInt(positionIdStr),
            },
            orderBy: { executedAt: "desc" },
            select: { id: true, masterExecutionVaultId: true },
          });

          // Upsert the copier Trade row (idempotent on signature).
          if (event.signature) {
            const copierVaultRow = await prisma.copierVault.findUnique({
              where: { vaultPda: copierVaultPda },
              select: { id: true, masterExecutionVaultId: true },
            });

            await prisma.trade.upsert({
              where: { signature: event.signature },
              create: {
                signature: event.signature,
                vaultPda: copierVaultPda,
                vaultType: VaultType.COPIER,
                tokenIn,
                tokenOut,
                tradeType,
                assetMint,
                amountInRaw,
                amountOutRaw,
                amountInDecimal,
                amountOutDecimal,
                slippage,
                status: fullyExecuted ? TradeStatus.CONFIRMED : TradeStatus.PENDING,
                masterTradeId: masterTrade?.id,
                masterExecutionVaultId:
                  masterTrade?.masterExecutionVaultId ??
                  copierVaultRow?.masterExecutionVaultId,
                copierVaultId: copierVaultRow?.id,
              },
              update: {
                amountInRaw,
                amountOutRaw,
                amountInDecimal,
                amountOutDecimal,
                slippage,
                status: fullyExecuted ? TradeStatus.CONFIRMED : TradeStatus.PENDING,
                masterTradeId: masterTrade?.id,
                masterExecutionVaultId:
                  masterTrade?.masterExecutionVaultId ??
                  copierVaultRow?.masterExecutionVaultId,
                copierVaultId: copierVaultRow?.id,
              },
            });

            // Upsert Position row for the copier.
            if (copierVaultRow?.id && assetMint) {
              await prisma.position.upsert({
                where: {
                  vaultPda_vaultType_assetMint: {
                    vaultPda: copierVaultPda,
                    vaultType: VaultType.COPIER,
                    assetMint,
                  },
                },
                create: {
                  vaultPda: copierVaultPda,
                  vaultType: VaultType.COPIER,
                  assetMint,
                  positionId: BigInt(positionIdStr),
                  state: isBuy ? "OPEN" : "CLOSED",
                  copierVaultId: copierVaultRow.id,
                },
                update: {
                  positionId: BigInt(positionIdStr),
                  state: isBuy ? "OPEN" : "CLOSED",
                },
              });
            }

            // Refresh the copier vault's on-chain SOL balance.
            try {
              const balance = await this.connection.getBalance(
                new PublicKey(copierVaultPda),
              );
              if (copierVaultRow?.id) {
                await prisma.copierVault.update({
                  where: { id: copierVaultRow.id },
                  data: { balance: BigInt(balance), updatedAt: new Date() },
                });
              }
            } catch (balErr: unknown) {
              log.warn("⚠️ Failed to refresh copier balance after mirror", {
                copierVault: copierVaultPda,
                error: balErr instanceof Error ? balErr.message : String(balErr),
              });
            }
          }

          // ── Notification ────────────────────────────────────────────────
          const copierVaultForNotif = await prisma.copierVault.findUnique({
            where: { vaultPda: copierVaultPda },
            select: {
              copier: { select: { id: true } },
              masterExecutionVaultPda: true,
            },
          });
          if (copierVaultForNotif) {
            await createNotification({
              userId: copierVaultForNotif.copier.id,
              type: NotificationType.TRADE_MIRRORED,
              title: "Trade Mirrored",
              message: `A trade from ${copierVaultForNotif.masterExecutionVaultPda.slice(0, 8)}... was mirrored to your vault.`,
              data: {
                vaultAddress: copierVaultPda,
                signature: event.signature,
                ...event.data,
              },
            });
          }

          log.info("✅ Mirror trade fully processed", {
            copierVault: copierVaultPda,
            masterVault: masterVaultPda,
            signature: event.signature,
          });
          break;
        }
        case VaultEventType.FEE_COLLECTED: {
          log.info("💰 Fee Collected", {
            vaultAddress: event.vaultAddress,
            signature: event.signature,
          });
          await this.storeEvent(event);
          // Notify master trader about fee collection
          const masterVaultForFee =
            await prisma.masterExecutionVault.findUnique({
              where: { vaultPda: event.vaultAddress },
              select: { user: { select: { id: true } } },
            });
          if (masterVaultForFee) {
            const feeAmount = event.data.totalFee || event.data.traderFee || 0;
            const feeNum = Number(parseBigInt(feeAmount)) / 1e9;
            await createNotification({
              userId: masterVaultForFee.user.id,
              type: NotificationType.FEE_COLLECTED,
              title: "Fee Collected",
              message: `Trading fee of ${feeNum.toFixed(4)} SOL has been collected.`,
              data: {
                vaultAddress: event.vaultAddress,
                signature: event.signature,
                ...event.data,
              },
            });
          }
          break;
        }
        case VaultEventType.STATUS_CHANGED: {
          log.info("⏸️ Vault Status Changed", event);
          await this.storeEvent(event);
          // Notify user about vault status change
          const statusVaultType = event.data.vaultType;
          const statusVaultPda = event.vaultAddress;
          if (statusVaultType === "MASTER") {
            const masterVault = await prisma.masterExecutionVault.findUnique({
              where: { vaultPda: statusVaultPda },
              select: { user: { select: { id: true } } },
            });
            if (masterVault) {
              const isPaused = event.data.isPaused;
              await createNotification({
                userId: masterVault.user.id,
                type: NotificationType.STATUS_CHANGED,
                title: isPaused ? "Vault Paused" : "Vault Resumed",
                message: `Your master vault has been ${isPaused ? "paused" : "resumed"}.`,
                data: {
                  vaultAddress: statusVaultPda,
                  isPaused,
                  actionBy: event.data.actionBy,
                },
              });
            }
          } else {
            const copierVault = await prisma.copierVault.findUnique({
              where: { vaultPda: statusVaultPda },
              select: { copier: { select: { id: true } } },
            });
            if (copierVault) {
              const isPaused = event.data.isPaused;
              await createNotification({
                userId: copierVault.copier.id,
                type: NotificationType.STATUS_CHANGED,
                title: isPaused
                  ? "Copy Trading Paused"
                  : "Copy Trading Resumed",
                message: `Your copy trading ${isPaused ? "has been paused" : "is now active"}.`,
                data: {
                  vaultAddress: statusVaultPda,
                  isPaused,
                  actionBy: event.data.actionBy,
                },
              });
            }
          }
          break;
        }
        default:
          log.warn("Unknown event type", event);
      }
    } catch (error: any) {
      log.error(`[Indexer] Failed to process event: ${JSON.stringify(event)}`, {
        errorMsg: error instanceof Error ? error.message : String(error),
        errorStack: error instanceof Error ? error.stack : undefined,
      });
    }
  }

  /**
   * Get all stored events for a specific vault
   * This returns events ordered from most recent to oldest
   * for the given vault address
   */
  async getVaultEvents(vaultAddress: string) {
    return await prisma.vaultEvent.findMany({
      where: { vaultAddress },
      orderBy: { timestamp: "desc" },
    });
  }

  /**
   * Get a limited list of the most recent events across all vaults
   * This provides a global event feed ordered from newest to oldest
   */
  async getRecentEvents(limit: number = 100) {
    return await prisma.vaultEvent.findMany({
      orderBy: { timestamp: "desc" },
      take: limit,
    });
  }

  /**
   * Get all events that are marked as unprocessed
   * This is intended for retry or background processing flows
   * that need pending events
   */
  async getUnprocessedEvents() {
    return await prisma.vaultEvent.findMany({
      where: { processed: false },
      orderBy: { timestamp: "asc" },
    });
  }

  /**
   * Mark a specific event as processed
   * This updates the event record so it is not returned as
   * pending in subsequent queries
   */
  async markEventAsProcessed(signature: string) {
    await prisma.vaultEvent.update({
      where: { signature },
      data: { processed: true },
    });
  }
}

export default EventListenerService;
