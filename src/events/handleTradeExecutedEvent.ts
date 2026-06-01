import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent } from "../services/EventListenerService";
import { VaultEventType } from "@zephyr/db";
import EventListenerService from "../services/EventListenerService";
import { Logger } from "winston";
import { parseEventTimestamp } from "./eventHelpers";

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
  price?: { toString: () => string };
  entryPrice?: { toString: () => string };
}

export async function handleTradeExecutedEvent(
  event: { name: string; data: any },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const tradeExecutedEventData = event.data;
  
  // Support both camelCase (Anchor decode) and snake_case (IDL raw)
  const tokenIn = tradeExecutedEventData.tokenIn ?? tradeExecutedEventData.token_in ?? tradeExecutedEventData.inputMint ?? tradeExecutedEventData.input_mint;
  const tokenOut = tradeExecutedEventData.tokenOut ?? tradeExecutedEventData.token_out ?? tradeExecutedEventData.outputMint ?? tradeExecutedEventData.output_mint;
  const masterWallet = tradeExecutedEventData.masterWallet ?? tradeExecutedEventData.master_wallet;
  const masterVault = tradeExecutedEventData.masterVault ?? tradeExecutedEventData.master_vault;
  const amountIn = tradeExecutedEventData.amountIn ?? tradeExecutedEventData.amount_in;
  const minAmountOut = tradeExecutedEventData.minAmountOut ?? tradeExecutedEventData.min_amount_out;
  const price = tradeExecutedEventData.price ?? tradeExecutedEventData.price;
  const timestamp = tradeExecutedEventData.timestamp;

  if (!tokenIn || !tokenOut || !masterVault) {
    log.error("❌ Missing critical fields in trade event", { 
      eventName: event.name, 
      hasTokenIn: !!tokenIn, 
      hasTokenOut: !!tokenOut,
      hasMasterVault: !!masterVault 
    });
    return;
  }

  const vaultAddress = typeof masterVault === 'string' ? masterVault : masterVault.toBase58();

  const vaultEvent: VaultEvent = {
    type: VaultEventType.TRADE_EXECUTED,
    vaultAddress,
    timestamp: new Date(parseEventTimestamp(timestamp)),
    signature: tx.transaction.signatures[0],
    data: {
      vaultAddress,
      masterVault: vaultAddress,
      masterWallet: masterWallet ? (typeof masterWallet === 'string' ? masterWallet : masterWallet.toBase58()) : vaultAddress,
      tokenIn: typeof tokenIn === 'string' ? tokenIn : tokenIn.toBase58(),
      tokenOut: typeof tokenOut === 'string' ? tokenOut : tokenOut.toBase58(),
      amountIn: amountIn?.toString() ?? "0",
      minAmountOut: minAmountOut?.toString() ?? "0",
      oraclePrice: price?.toString() ?? null,
    },
  };
  await eventListener.handleTradeExecuted(vaultEvent);
  log.info("✅ Trade Executed Event Handled", { signature: tx.transaction.signatures[0] });
}
