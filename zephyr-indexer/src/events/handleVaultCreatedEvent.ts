import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEventType } from "@zephyr/db";
import EventListenerService from "../services/EventListenerService";
import { Logger } from "winston";
import { parseEventTimestamp } from "./eventHelpers";

interface VaultCreatedEventData {
  masterVault: { toBase58: () => string } | null;
  copierVault: { toBase58: () => string } | null;
  masterWallet: { toBase58: () => string } | null;
  copierWallet: { toBase58: () => string } | null;
  timestamp: { toNumber: () => number };
}

export async function handleVaultCreatedEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const data = event.data as VaultCreatedEventData;

  // Determine type based on which field is "Some" (not null)
  // Master vault creation: copier_vault = None, copier_wallet = None
  // Copier vault creation: copier_vault = Some(address), copier_wallet = Some(address)
  const isCopierVault = data.copierVault !== null;
  const vaultAddress = isCopierVault ? data.copierVault : data.masterVault;

  // Check which field exists in the event to determine type
  if (vaultAddress) {
    await eventListener.handleVaultCreated({
      type: VaultEventType.VAULT_CREATED,
      vaultAddress: vaultAddress.toBase58(),
      timestamp: new Date(parseEventTimestamp(data.timestamp)),
      signature: tx.transaction.signatures[0],
      data: {
        vaultType: isCopierVault ? "COPIER" : "MASTER",
        masterWallet: data.masterWallet?.toBase58(),
        copierWallet: data.copierWallet?.toBase58(),
        // Linkage
        masterVaultLink: data.masterVault?.toBase58(),
      },
    });
    log.info("Vault Created Event Handled", {
      signature: tx.transaction.signatures[0],
    });
  } else {
    log.warn("VaultCreatedEvent received with no vault address", {
      data: event.data,
    });
  }
}
