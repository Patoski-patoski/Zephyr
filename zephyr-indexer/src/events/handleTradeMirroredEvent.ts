import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent, VaultEventType } from "@zephyr/db";
import EventListenerService from "../services/EventListenerService";
import { Logger } from "winston";
import { prisma, VaultType, TradeStatus } from "@zephyr/db";
import { Decimal } from "@prisma/client/runtime/client";
import { parseEventTimestamp, parseEventBigInt } from "./eventHelpers";

interface TradeMirroredEventData {
  copierVault: { toBase58: () => string };
  masterVault: { toBase58: () => string };
  masterPositionId: { toString: () => string };
  assetMint: { toBase58: () => string };
  tradeType: { buy?: {} | null; sell?: {} | null; partialSell?: {} | null };
  masterAmount: { toString: () => string };
  copierAmount: { toString: () => string };
  price: { toString: () => string };
  slippageBps: number;
  timestamp: { toNumber: () => number };
  fullyExecuted: boolean;
  filledAmount: { toString: () => string };
}

export async function handleTradeMirroredEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const eventData = event.data as TradeMirroredEventData;

  const vaultEvent: VaultEvent = {
    type: VaultEventType.TRADE_MIRRORED,
    vaultAddress: eventData.copierVault.toBase58(),
    timestamp: new Date(parseEventTimestamp(eventData.timestamp)),
    signature: tx.transaction.signatures[0],
    data: {
      copierVault: eventData.copierVault.toBase58(),
      masterVault: eventData.masterVault.toBase58(),
      masterPositionId: eventData.masterPositionId.toString(),
      assetMint: eventData.assetMint.toBase58(),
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
    copierVault: eventData.copierVault.toBase58(),
    masterVault: eventData.masterVault.toBase58(),
    copierAmount: eventData.copierAmount.toString(),
    signature: tx.transaction.signatures[0],
  });

  await eventListener.storeEvent(vaultEvent);

  // Find the master trade signature
  const masterTrade = await prisma.trade.findFirst({
    where: {
      vaultPda: eventData.masterVault.toBase58(),
      vaultType: VaultType.MASTER,
    },
    orderBy: { executedAt: "desc" },
  });

  // Get the copier vault to find masterExecutionVaultId
  const copierVault = await prisma.copierVault.findUnique({
    where: { vaultPda: eventData.copierVault.toBase58() },
    select: { id: true, masterExecutionVaultId: true },
  });

  // Parse amounts
  const amountInRaw = parseEventBigInt(eventData.copierAmount.toString());
  const amountOutRaw = parseEventBigInt(eventData.filledAmount.toString());
  const amountInDecimal = new Decimal(parseEventBigInt(eventData.copierAmount.toString()).toString()).div(1_000_000_000);
  const amountOutDecimal = new Decimal(parseEventBigInt(eventData.filledAmount.toString()).toString()).div(1_000_000_000);
  const slippage = new Decimal(eventData.slippageBps).div(10000);

  // Create the mirrored trade record (idempotent)
  const signature = tx.transaction.signatures[0];
  await prisma.trade.upsert({
    where: { signature },
    create: {
      signature,
      vaultPda: eventData.copierVault.toBase58(),
      vaultType: VaultType.COPIER,
      // Determine tokenIn/tokenOut from event direction. Event provides assetMint (the traded asset) and tradeType.
      // For buy: tokenIn is quote (likely SOL/USDC), tokenOut is assetMint. For sell: tokenIn is assetMint, tokenOut is quote.
      tokenIn: eventData.tradeType.buy ? (eventData.quoteMint?.toBase58 ? eventData.quoteMint.toBase58() : eventData.quoteMint) : eventData.assetMint.toBase58(),
      tokenOut: eventData.tradeType.buy ? eventData.assetMint.toBase58() : (eventData.quoteMint?.toBase58 ? eventData.quoteMint.toBase58() : eventData.quoteMint),
      amountInRaw,
      amountOutRaw,
      amountInDecimal,
      amountOutDecimal,
      slippage,
      status: eventData.fullyExecuted ? TradeStatus.CONFIRMED : TradeStatus.PENDING,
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
      status: eventData.fullyExecuted ? TradeStatus.CONFIRMED : TradeStatus.PENDING,
      masterTradeId: masterTrade?.id,
      masterExecutionVaultId: masterTrade?.masterExecutionVaultId,
      copierVaultId: copierVault?.id,
    },
  });

  log.info("✅ Mirrored trade recorded in database", {
    copierVault: eventData.copierVault.toBase58(),
    signature: tx.transaction.signatures[0],
  });
}
