import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent, VaultEventType } from "@zephyr/db";
import EventListenerService from "../services/EventListenerService";
import { Logger } from "winston";
import { prisma } from "@zephyr/db";
import { parseEventTimestamp, parseEventBigInt } from "./eventHelpers";

interface FeeClaimedEventData {
  masterVault: { toBase58: () => string };
  masterWallet: { toBase58: () => string };
  amountClaimed: { toString: () => string };
  remainingFees: { toString: () => string };
  timestamp: { toNumber: () => number };
}

export async function handleFeeClaimedEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const eventData = event.data as FeeClaimedEventData;

  log.info("💸 Fee Claimed Event Detected", {
    masterVault: eventData.masterVault.toBase58(),
    masterWallet: eventData.masterWallet.toBase58(),
    amountClaimed: eventData.amountClaimed.toString(),
    remainingFees: eventData.remainingFees.toString(),
    signature: tx.transaction.signatures[0],
  });

  const amountClaimedRaw = parseEventBigInt(eventData.amountClaimed.toString());
  const remainingFeesRaw = parseEventBigInt(eventData.remainingFees.toString());

  // Store event
  const vaultEvent: VaultEvent = {
    type: VaultEventType.FEE_CLAIMED,
    vaultAddress: eventData.masterVault.toBase58(),
    timestamp: new Date(parseEventTimestamp(eventData.timestamp)),
    signature: tx.transaction.signatures[0],
    data: {
      masterVault: eventData.masterVault.toBase58(),
      masterWallet: eventData.masterWallet.toBase58(),
      amountClaimed: eventData.amountClaimed.toString(),
      remainingFees: eventData.remainingFees.toString(),
    },
  };

  await eventListener.storeEvent(vaultEvent);

  // Update master vault: set totalFeesEarned to remaining (what was claimed is subtracted on-chain)
  await prisma.masterExecutionVault.update({
    where: { vaultPda: eventData.masterVault.toBase58() },
    data: {
      totalFeesEarned: remainingFeesRaw,
      updatedAt: new Date(),
    },
  });

  log.info("✅ Fee claimed event processed", {
    masterVault: eventData.masterVault.toBase58(),
    amountClaimed: (Number(amountClaimedRaw) / 1e9).toFixed(4),
    remainingFees: (Number(remainingFeesRaw) / 1e9).toFixed(4),
  });
}
