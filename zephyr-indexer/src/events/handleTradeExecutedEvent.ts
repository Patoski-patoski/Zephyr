import { ParsedTransactionWithMeta } from "@solana/web3.js";
import { VaultEvent } from "../services/EventListenerService";
import { VaultEventType, TradeType } from "@zephyr/db";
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
  // Multi-position migration: explicit per-slot fields
  assetMint?: { toBase58: () => string };
  positionId?: { toString: () => string };
  positionState?:
    | { open?: object; closed?: object; partialClosed?: object }
    | string;
  positionSize?: { toString: () => string };
  realizedProfit?: { toString: () => string };
  tradeType?: { buy?: object; sell?: object; partialSell?: object } | string;
}

/**
 * Coerce an Anchor-decoded enum variant into our Prisma `TradeType` enum
 *
 * Anchor returns enum variants as objects whose single key is the
 * camelCased variant name (e.g. `{ partialSell: {} }`). We accept that
 * shape, a raw string, or undefined (default BUY)
 */
function coerceTradeType(raw: unknown): TradeType {
  if (raw == null) return TradeType.BUY;
  if (typeof raw === "string") {
    const upper = raw.toUpperCase();
    if (upper === "BUY") return TradeType.BUY;
    if (upper === "SELL") return TradeType.SELL;
    if (upper === "PARTIAL_SELL" || upper === "PARTIALSELL")
      return TradeType.PARTIAL_SELL;
  }
  if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if ("buy" in obj) return TradeType.BUY;
    if ("sell" in obj) return TradeType.SELL;
    if ("partialSell" in obj || "partial_sell" in obj)
      return TradeType.PARTIAL_SELL;
  }
  return TradeType.BUY;
}

/**
 * For multi-position: derive the asset_mint this trade affects
 * BUY → token_out (the asset acquired)
 * SELL / PARTIAL_SELL → token_in (the asset sold)
 * Falls back to the explicit `asset_mint` field on the event if present
 */
function deriveAssetMint(
  tradeType: TradeType,
  explicit: unknown,
  tokenIn: string | undefined,
  tokenOut: string | undefined,
): string | undefined {
  if (explicit) {
    return typeof explicit === "string"
      ? explicit
      : (explicit as { toBase58: () => string }).toBase58();
  }
  if (tradeType === TradeType.BUY) return tokenOut;
  return tokenIn;
}

export async function handleTradeExecutedEvent(
  event: { name: string; data: TradeExecutedEventData },
  tx: ParsedTransactionWithMeta,
  eventListener: EventListenerService,
  log: Logger,
): Promise<void> {
  const tradeExecutedEventData = event.data as any;

  // Support both camelCase (Anchor decode) and snake_case (IDL raw)
  const tokenIn =
    tradeExecutedEventData.tokenIn ??
    tradeExecutedEventData.token_in ??
    tradeExecutedEventData.inputMint ??
    tradeExecutedEventData.input_mint;
  const tokenOut =
    tradeExecutedEventData.tokenOut ??
    tradeExecutedEventData.token_out ??
    tradeExecutedEventData.outputMint ??
    tradeExecutedEventData.output_mint;
  const masterWallet =
    tradeExecutedEventData.masterWallet ?? tradeExecutedEventData.master_wallet;
  const masterVault =
    tradeExecutedEventData.masterVault ?? tradeExecutedEventData.master_vault;
  const amountIn =
    tradeExecutedEventData.amountIn ?? tradeExecutedEventData.amount_in;
  const minAmountOut =
    tradeExecutedEventData.minAmountOut ??
    tradeExecutedEventData.min_amount_out;
  const price = tradeExecutedEventData.price ?? tradeExecutedEventData.price;
  const timestamp = tradeExecutedEventData.timestamp;

  if (!tokenIn || !tokenOut || !masterVault) {
    log.error("❌ Missing critical fields in trade event", {
      eventName: event.name,
      hasTokenIn: !!tokenIn,
      hasTokenOut: !!tokenOut,
      hasMasterVault: !!masterVault,
    });
    return;
  }

  const vaultAddress =
    typeof masterVault === "string" ? masterVault : masterVault.toBase58();
  const tokenInStr = typeof tokenIn === "string" ? tokenIn : tokenIn.toBase58();
  const tokenOutStr =
    typeof tokenOut === "string" ? tokenOut : tokenOut.toBase58();

  const tradeType = coerceTradeType(
    tradeExecutedEventData.tradeType ?? tradeExecutedEventData.trade_type,
  );
  const assetMint = deriveAssetMint(
    tradeType,
    tradeExecutedEventData.assetMint ?? tradeExecutedEventData.asset_mint,
    tokenInStr,
    tokenOutStr,
  );

  const vaultEvent: VaultEvent = {
    type: VaultEventType.TRADE_EXECUTED,
    vaultAddress,
    timestamp: new Date(parseEventTimestamp(timestamp)),
    signature: tx.transaction.signatures[0],
    data: {
      vaultAddress,
      masterVault: vaultAddress,
      masterWallet: masterWallet
        ? typeof masterWallet === "string"
          ? masterWallet
          : masterWallet.toBase58()
        : vaultAddress,
      tokenIn: tokenInStr,
      tokenOut: tokenOutStr,
      amountIn: amountIn?.toString() ?? "0",
      minAmountOut: minAmountOut?.toString() ?? "0",
      oraclePrice: price?.toString() ?? null,
      // Multi-position migration context:
      tradeType,
      assetMint,
      positionId:
        (
          tradeExecutedEventData.positionId ??
          tradeExecutedEventData.position_id
        )?.toString() ?? "0",
      positionState:
        tradeExecutedEventData.positionState ??
        tradeExecutedEventData.position_state ??
        null,
      positionSize:
        (
          tradeExecutedEventData.positionSize ??
          tradeExecutedEventData.position_size
        )?.toString() ?? "0",
      realizedProfit:
        (
          tradeExecutedEventData.realizedProfit ??
          tradeExecutedEventData.realized_profit
        )?.toString() ?? "0",
    },
  };
  await eventListener.handleTradeExecuted(vaultEvent);
  log.info("✅ Trade Executed Event Handled", {
    signature: tx.transaction.signatures[0],
  });
}
