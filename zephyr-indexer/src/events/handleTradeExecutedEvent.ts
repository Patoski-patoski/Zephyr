import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent } from "../services/EventListenerService";
import { VaultEventType } from "@zephyr/db";
import EventListenerService from "../services/EventListenerService";
import { Logger } from "winston";

interface TradeExecutedEventData {
  masterVault: { toBase58: () => string };
  masterWallet?: { toBase58: () => string };
  tokenIn?: { toBase58: () => string };
  tokenOut?: { toBase58: () => string };
  inputMint?: { toBase58: () => string };
  outputMint?: { toBase58: () => string };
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
  
  const tokenIn = tradeExecutedEventData.tokenIn ?? tradeExecutedEventData.inputMint;
  const tokenOut = tradeExecutedEventData.tokenOut ?? tradeExecutedEventData.outputMint;
  const masterWallet = tradeExecutedEventData.masterWallet;

  if (!tokenIn || !tokenOut) {
    log.error("Missing token addresses in event", { eventName: event.name, data: tradeExecutedEventData });
    return;
  }

  const vaultAddress = tradeExecutedEventData.masterVault.toBase58();

  const vaultEvent: VaultEvent = {
    type: VaultEventType.TRADE_EXECUTED,
    vaultAddress,
    timestamp: new Date(tradeExecutedEventData.timestamp.toNumber() * 1000),
    signature: tx.transaction.signatures[0],
    data: {
      vaultAddress,
      masterVault: vaultAddress,
      masterWallet: masterWallet?.toBase58() ?? vaultAddress,
      tokenIn: tokenIn.toBase58(),
      tokenOut: tokenOut.toBase58(),
      amountIn: tradeExecutedEventData.amountIn.toString(),
      minAmountOut: tradeExecutedEventData.minAmountOut.toString(),
    },
  };
  await eventListener.handleTradeExecuted(vaultEvent);
  log.info("Trade Executed Event Handled", { signature: tx.transaction.signatures[0] });
}
