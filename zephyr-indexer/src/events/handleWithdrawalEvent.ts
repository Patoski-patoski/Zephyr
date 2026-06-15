import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent } from "../services/EventListenerService";
import { VaultEventType, VaultType } from "@zephyr/db";
import EventListenerService from "../services/EventListenerService";
import { Logger } from "winston";
import { prisma } from "@zephyr/db";
import { parseEventTimestamp } from "./eventHelpers";

interface WithdrawalEventData {
  vault: { toBase58: () => string };
  withdrawer: { toBase58: () => string };
  amount: { toString: () => string };
  newBalance?: { toString: () => string };
  timestamp?: { toNumber: () => number };
}

async function determineVaultType(vaultAddress: string): Promise<VaultType> {
  const masterVault = await prisma.masterExecutionVault.findUnique({
    where: { vaultPda: vaultAddress },
  });

  if (masterVault) {
    return VaultType.MASTER;
  }

  return VaultType.COPIER;
}

export async function handleWithdrawalEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const withdrawalEventData = event.data as WithdrawalEventData;

  const vaultAddress = withdrawalEventData.vault.toBase58();
  const vaultType = await determineVaultType(vaultAddress);

  log.info("💸 Processing withdrawal event", {
    vaultAddress,
    vaultType,
    signature: tx.transaction.signatures[0],
  });

  const vaultEvent: VaultEvent = {
    type: VaultEventType.WITHDRAWAL,
    vaultAddress,
    timestamp: new Date(parseEventTimestamp(withdrawalEventData.timestamp)),
    signature: tx.transaction.signatures[0],
    data: {
      withdrawer: withdrawalEventData.withdrawer?.toBase58(),
      amount: withdrawalEventData.amount?.toString(),
      newBalance: withdrawalEventData.newBalance?.toString(),
      vaultType,
      vaultAddress,
    },
  };

  await eventListener.handleWithdrawal(vaultEvent);
  log.info("✅ Withdrawal event stored", {
    signature: tx.transaction.signatures[0],
  });
}
