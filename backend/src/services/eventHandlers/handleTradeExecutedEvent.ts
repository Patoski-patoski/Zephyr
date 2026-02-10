import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent } from "../EventListenerService";
import { VaultEventType } from "../../generated/prisma/enums";
import EventListenerService from "../EventListenerService";
import { Logger } from "winston"; // Assuming winston for logger

interface TradeExecutedEventData {
  masterVault: { toBase58: () => string };
  masterWallet: { toBase58: () => string };
  tokenIn: { toBase58: () => string };
  tokenOut: { toBase58: () => string };
  amountIn: { toString: () => string };
  minAmountOut: { toString: () => string };
  timestamp: { toNumber: () => number };
}

export async function handleTradeExecutedEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const tradeExecutedEventData = event.data as TradeExecutedEventData;

  const vaultEvent: VaultEvent = {
    type: VaultEventType.TRADE_EXECUTED,
    vaultAddress: tradeExecutedEventData.masterVault.toBase58(),
    timestamp: new Date(
      tradeExecutedEventData.timestamp.toNumber() * 1000,
    ), // Convert from Solana timestamp (s) to JS Date (ms)
    signature: tx.transaction.signatures[0],
    data: {
      masterVault: tradeExecutedEventData.masterVault.toBase58(),
      masterWallet: tradeExecutedEventData.masterWallet.toBase58(),
      tokenIn: tradeExecutedEventData.tokenIn.toBase58(),
      tokenOut: tradeExecutedEventData.tokenOut.toBase58(),
      // Convert BN to string for EventListener to handle BigInt conversion
      amountIn: tradeExecutedEventData.amountIn.toString(),
      minAmountOut: tradeExecutedEventData.minAmountOut.toString(),
    },
  };
  await eventListener.handleTradeExecuted(vaultEvent);
  log.info("Trade Executed Event Handled", { signature: tx.transaction.signatures[0] });
}