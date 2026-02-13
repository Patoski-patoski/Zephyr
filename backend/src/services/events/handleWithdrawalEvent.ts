import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent } from "../EventListenerService";
import { VaultEventType } from "../../generated/prisma/enums";
import EventListenerService from "../EventListenerService";
import { Logger } from "winston"; // Assuming winston for logger

interface WithdrawalEventData {
  vault: { toBase58: () => string };
  withdrawer: { toBase58: () => string };
  amount: { toString: () => string };
  newBalance?: { toString: () => string }; // New balance might not always be in the event data
  timestamp?: { toNumber: () => number };
}

export async function handleWithdrawalEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const withdrawalEventData = event.data as WithdrawalEventData;

  const vaultEvent: VaultEvent = {
    type: VaultEventType.WITHDRAWAL,
    vaultAddress: withdrawalEventData.vault.toBase58(),
    timestamp: new Date(
      withdrawalEventData.timestamp?.toNumber() * 1000 || Date.now(),
    ),
    signature: tx.transaction.signatures[0],
    data: {
      withdrawer: withdrawalEventData.withdrawer?.toBase58(),
      amount: withdrawalEventData.amount?.toString(),
      newBalance: withdrawalEventData.newBalance?.toString(),
    },
  };

  await eventListener.handleWithdrawal(vaultEvent);
  log.info("Withdrawal Event Handled", { signature: tx.transaction.signatures[0] });
}