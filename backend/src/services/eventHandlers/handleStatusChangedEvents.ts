import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent } from "../EventListenerService";
import { VaultEventType } from "../../generated/prisma/enums";
import EventListenerService from "../EventListenerService";
import { Logger } from "winston"; // Assuming winston for logger

interface StatusChangedEventData {
  copierVault?: { toBase58: () => string };
  masterVault?: { toBase58: () => string };
  isPaused: boolean;
  actionBy: { toBase58: () => string };
  timestamp: { toNumber: () => number };
}

export async function handleStatusChangedEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const data = event.data as StatusChangedEventData;

  const isMaster = event.name === "VaultResumedEvent"; // VaultResumedEvent implies master vault status change
  const vaultAddress = isMaster
    ? data.masterVault?.toBase58()
    : data.copierVault?.toBase58();

  if (!vaultAddress) {
    log.warn("StatusChanged event received with no vault address", { data: event.data, eventName: event.name });
    return;
  }

  await eventListener.handleStatusChange({
    type: VaultEventType.STATUS_CHANGED,
    vaultAddress: vaultAddress,
    timestamp: new Date(data.timestamp.toNumber() * 1000),
    signature: tx.transaction.signatures[0],
    data: {
      vaultType: isMaster ? "MASTER" : "COPIER",
      isPaused: data.isPaused, // Boolean
      actionBy: data.actionBy.toBase58(),
    },
  });
  log.info("Status Changed Event Handled", { signature: tx.transaction.signatures[0] });
}
