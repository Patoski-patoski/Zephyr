import { ParsedTransactionWithMeta, PublicKey } from "@solana/web3.js";
import { VaultEvent, VaultEventType } from "@zephyr/db";
import EventListenerService from "../services/EventListenerService";
import { Logger } from "winston";
import { prisma, VaultType, TradeStatus, TradeType } from "@zephyr/db";
import { Decimal } from "@prisma/client/runtime/client";
import { parseEventTimestamp, parseEventBigInt } from "./eventHelpers";

interface TradeMirroredEventData {
  copierVault: { toBase58: () => string };
  masterVault: { toBase58: () => string };
  masterPositionId: { toString: () => string };
  assetMint: { toBase58: () => string };
  tradeType:
    | { buy?: object | null; sell?: object | null; partialSell?: object | null }
    | string;
  masterAmount: { toString: () => string };
  copierAmount: { toString: () => string };
  price: { toString: () => string };
  slippageBps: number;
  timestamp: { toNumber: () => number };
  fullyExecuted: boolean;
  filledAmount: { toString: () => string };
}

/**
 * Coerce an Anchor-decoded enum variant into our Prisma `TradeType` enum
 */
function coerceTradeType(raw: unknown): TradeType {
  if (raw == null) return TradeType.BUY;
  if (typeof raw === "string") {
    const upper = raw.toUpperCase();
    if (upper === "BUY") return TradeType.BUY;
    if (upper === "SELL") return TradeType.SELL;
    if (upper === "PARTIAL_SELL" || upper === "PARTIALSELL")
      return TradeType.PARTIAL_SELL;
  }
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if ("buy" in obj) return TradeType.BUY;
    if ("sell" in obj) return TradeType.SELL;
    if ("partialSell" in obj || "partial_sell" in obj)
      return TradeType.PARTIAL_SELL;
  }
  return TradeType.BUY;
}

export async function handleTradeMirroredEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const eventData = event.data as TradeMirroredEventData;
  const signature = tx.transaction.signatures[0];
  const copierVaultPda = eventData.copierVault.toBase58();
  const masterVaultPda = eventData.masterVault.toBase58();
  const assetMint = eventData.assetMint.toBase58();

  const tradeType = coerceTradeType(eventData.tradeType);

  const vaultEvent: VaultEvent = {
    type: VaultEventType.TRADE_MIRRORED,
    vaultAddress: copierVaultPda,
    timestamp: new Date(parseEventTimestamp(eventData.timestamp)),
    signature,
    data: {
      copierVault: copierVaultPda,
      masterVault: masterVaultPda,
      masterPositionId: eventData.masterPositionId.toString(),
      assetMint,
      tradeType: eventData.tradeType,
      masterAmount: eventData.masterAmount.toString(),
      copierAmount: eventData.copierAmount.toString(),
      price: eventData.price.toString(),
      slippageBps: eventData.slippageBps,
      fullyExecuted: eventData.fullyExecuted,
      filledAmount: eventData.filledAmount.toString(),
    },
  };

  log.info("📝 Trade Mirrored Event Detected", {
    copierVault: copierVaultPda,
    masterVault: masterVaultPda,
    copierAmount: eventData.copierAmount.toString(),
    signature,
  });

  await eventListener.storeEvent(vaultEvent);

  // Find the master trade record that this mirrors. We need to find the
  // trade on the master vault that matches (assetMint, positionId) so we
  // can correlate the copier trade to the right master row
  const masterTrade = await prisma.trade.findFirst({
    where: {
      vaultPda: masterVaultPda,
      vaultType: VaultType.MASTER,
      assetMint,
      positionId: BigInt(eventData.masterPositionId.toString()),
    },
    orderBy: { executedAt: "desc" },
  });

  // Get the copier vault to find masterExecutionVaultId
  const copierVault = await prisma.copierVault.findUnique({
    where: { vaultPda: copierVaultPda },
    select: { id: true, masterExecutionVaultId: true },
  });

  // Parse amounts
  const amountInRaw = parseEventBigInt(eventData.copierAmount.toString());
  const amountOutRaw = parseEventBigInt(eventData.filledAmount.toString());
  const amountInDecimal = new Decimal(amountInRaw.toString()).div(
    1_000_000_000,
  );
  const amountOutDecimal = new Decimal(amountOutRaw.toString()).div(
    1_000_000_000,
  );
  const slippage = new Decimal(eventData.slippageBps).div(10000);

  // For mirrored trades, we don't know the quote mint from the event, so
  // we set tokenIn/tokenOut based on direction: BUY → SOL is in, asset is
  // out. SELL/PARTIAL_SELL → asset is in, SOL is out
  const SOL_MINT = "So11111111111111111111111111111111111111112";
  const isBuy = tradeType === TradeType.BUY;
  const tokenIn = isBuy ? SOL_MINT : assetMint;
  const tokenOut = isBuy ? assetMint : SOL_MINT;

  // Create the mirrored trade record (idempotent)
  await prisma.trade.upsert({
    where: { signature },
    create: {
      signature,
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
      status: eventData.fullyExecuted
        ? TradeStatus.CONFIRMED
        : TradeStatus.PENDING,
      masterTradeId: masterTrade?.id,
      masterExecutionVaultId: masterTrade?.masterExecutionVaultId,
      copierVaultId: copierVault?.id,
    },
    update: {
      amountInRaw,
      amountOutRaw,
      amountInDecimal,
      amountOutDecimal,
      slippage,
      status: eventData.fullyExecuted
        ? TradeStatus.CONFIRMED
        : TradeStatus.PENDING,
      masterTradeId: masterTrade?.id,
      masterExecutionVaultId: masterTrade?.masterExecutionVaultId,
      copierVaultId: copierVault?.id,
    },
  });

  // Multi-position migration: upsert the copier's Position row for the
  // affected asset. We compute the new state from the on-chain slot
  // indirectly: the event's `fullyExecuted`/`filledAmount` aren't enough
  // to compute size/state, so we trust the next on-chain sync to
  // reconcile. We still record the position_id here so the
  // (vaultPda, assetMint) row is keyed correctly
  if (copierVault?.id) {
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
        positionId: BigInt(eventData.masterPositionId.toString()),
        state: tradeType === TradeType.SELL ? "CLOSED" : "OPEN",
        copierVaultId: copierVault.id,
      },
      update: {
        positionId: BigInt(eventData.masterPositionId.toString()),
      },
    });

    // REFRESH COPIER BALANCE
    try {
      const currentBalance = await eventListener
        .getConnection()
        .getBalance(new PublicKey(copierVaultPda));
      await prisma.copierVault.update({
        where: { id: copierVault.id },
        data: {
          balance: BigInt(currentBalance),
          updatedAt: new Date(),
        },
      });
      log.debug("✅ Copier balance refreshed", {
        copierVault: copierVaultPda,
        balance: currentBalance,
      });
    } catch (err: any) {
      log.warn("⚠️ Failed to refresh copier balance", {
        copierVault: copierVaultPda,
        error: err.message,
      });
    }
  }

  log.info("✅ Mirrored trade recorded in database", {
    copierVault: copierVaultPda,
    signature,
  });
}
