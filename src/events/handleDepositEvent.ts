import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent } from "../services/EventListenerService";
// import { VaultEventType } from "../../generated/prisma/enums";
import { VaultEventType } from "@zephyr/db";
import EventListenerService from "../services/EventListenerService";
import { Logger } from "winston"; // Assuming winston for logger

interface DepositEventData {
  vault: { toBase58: () => string };
  depositor: { toBase58: () => string };
  amount: { toString: () => string };
  newBalance: { toString: () => string };
  timestamp?: { toNumber: () => number };
}

export async function handleDepositEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const depositEventData = event.data as DepositEventData;

  const vaultAddress = depositEventData.vault.toBase58();

  const vaultEvent: VaultEvent = {
    type: VaultEventType.DEPOSIT,
    vaultAddress,
    timestamp: new Date(depositEventData.timestamp?.toNumber() * 1000 || Date.now()),
    signature: tx.transaction.signatures[0],
    data: {
      vaultAddress,
      depositor: depositEventData.depositor?.toBase58(),
      amount: depositEventData.amount?.toString(),
      newBalance: depositEventData.newBalance?.toString(),
    },
  };
  await eventListener.handleDeposit(vaultEvent);
  log.info("Deposit Event Handled", { signature: tx.transaction.signatures[0] });
}
