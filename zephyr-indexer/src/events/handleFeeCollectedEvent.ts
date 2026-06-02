// zephyr-indexer/src/events/handleFeeCollectedEvent.ts

import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent, VaultEventType } from "@zephyr/db";
import EventListenerService from "../services/EventListenerService";
import { Logger } from "winston";
import { prisma } from "@zephyr/db";
import { Decimal } from "@prisma/client/runtime/client";
import { parseEventTimestamp, parseEventBigInt } from "./eventHelpers";

interface FeeCollectedEventData {
  masterVault: { toBase58: () => string };
  totalFee: { toString: () => string };
  platformFee: { toString: () => string };
  traderFee: { toString: () => string };
  platformWallet: { toBase58: () => string };
  timestamp: { toNumber: () => number };
  tier: number;
  traderFeeBps: number;
}

export async function handleFeeCollectedEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const eventData = event.data as FeeCollectedEventData;

  log.info("💰 Fee Collected Event Detected", {
    masterVault: eventData.masterVault.toBase58(),
    totalFee: eventData.totalFee.toString(),
    platformFee: eventData.platformFee.toString(),
    traderFee: eventData.traderFee.toString(),
    tier: eventData.tier,
    signature: tx.transaction.signatures[0],
  });

  // Store event
  const vaultEvent: VaultEvent = {
    type: VaultEventType.FEE_COLLECTED,
    vaultAddress: eventData.masterVault.toBase58(),
    timestamp: new Date(parseEventTimestamp(eventData.timestamp)),
    signature: tx.transaction.signatures[0],
    data: {
      masterVault: eventData.masterVault.toBase58(),
      totalFee: eventData.totalFee.toString(),
      platformFee: eventData.platformFee.toString(),
      traderFee: eventData.traderFee.toString(),
      platformWallet: eventData.platformWallet.toBase58(),
      tier: eventData.tier,
      traderFeeBps: eventData.traderFeeBps,
    },
  };

  await eventListener.storeEvent(vaultEvent);

  // Update master vault with fee info
  const totalFeeRaw = parseEventBigInt(eventData.totalFee.toString());
  const traderFeeRaw = parseEventBigInt(eventData.traderFee.toString());
  const totalFeeDecimal = new Decimal(totalFeeRaw.toString()).div(1_000_000_000);
  const traderFeeDecimal = new Decimal(traderFeeRaw.toString()).div(1_000_000_000);

  await prisma.masterExecutionVault.update({
    where: { vaultPda: eventData.masterVault.toBase58() },
    data: {
      totalFeesEarned: { increment: traderFeeRaw },
      updatedAt: new Date(),
    },
  });

  // Find and update the associated trade if it exists.
  // Prefer matching by exact transaction signature (most robust). Fallback to
  // the most-recent confirmed trade for the vault if signature match not found
  // (backwards compatibility with older indexing runs).
  const signature = tx.transaction.signatures[0];

  let trade = null;
  try {
    trade = await prisma.trade.findUnique({
      where: { signature },
    });
  } catch (err) {
    // findUnique may throw if signature indexing not ready; ignore and fallback
    trade = null as any;
  }

  if (!trade) {
    trade = await prisma.trade.findFirst({
      where: {
        vaultPda: eventData.masterVault.toBase58(),
        status: "CONFIRMED",
      },
      orderBy: { executedAt: "desc" },
    });
  }

  if (trade) {
    await prisma.trade.update({
      where: { id: trade.id },
      data: {
        feesCollectedRaw: totalFeeRaw,
        feesCollectedDecimal: totalFeeDecimal,
      },
    });
  } else {
    log.warn("Could not find matching trade to attach fees to", {
      vault: eventData.masterVault.toBase58(),
      signature,
    });
  }

  log.info("✅ Fee collected event processed", {
    masterVault: eventData.masterVault.toBase58(),
    traderFee: traderFeeDecimal.toFixed(4),
  });
}
