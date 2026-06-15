import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent } from "../services/EventListenerService";
import { VaultEventType } from "@zephyr/db";
import EventListenerService from "../services/EventListenerService";
import { Logger } from "winston";
import { parseEventTimestamp } from "./eventHelpers";

interface DepositMasterEventData {
  vault: { toBase58: () => string };
  master: { toBase58: () => string };
  amount: { toString: () => string };
  newTotalDeposits: { toString: () => string };
  timestamp?: { toNumber: () => number };
}

export async function handleDepositMasterEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const depositMasterEventData = event.data as DepositMasterEventData;

  const vaultAddress = depositMasterEventData.vault.toBase58();

  const vaultEvent: VaultEvent = {
    type: VaultEventType.DEPOSIT_MASTER,
    vaultAddress,
    timestamp: new Date(parseEventTimestamp(depositMasterEventData.timestamp)),
    signature: tx.transaction.signatures[0],
    data: {
      vaultAddress,
      depositor: depositMasterEventData.master?.toBase58(),
      amount: depositMasterEventData.amount?.toString(),
      newBalance: depositMasterEventData.newTotalDeposits?.toString(),
      vaultType: "MASTER",
    },
  };

  await eventListener.handleDeposit(vaultEvent);
  log.info("Deposit Master Event Handled", {
    signature: tx.transaction.signatures[0],
  });
}
