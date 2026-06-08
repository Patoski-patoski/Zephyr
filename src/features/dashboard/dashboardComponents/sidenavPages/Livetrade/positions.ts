import type { Trade } from "../../../../trades/useTrades";
import type { PositionData } from "../../../../master/useUserVaults";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export type OpenTrade = Trade & { role: "master" | "copier" };

export function computeOpenPositions(
  copierTrades: Trade[],
  masterTrades: Trade[],
): OpenTrade[] {
  const allTrades: OpenTrade[] = [
    ...copierTrades.map((t) => ({ ...t, role: "copier" as const })),
    ...masterTrades.map((t) => ({ ...t, role: "master" as const })),
  ];

  return allTrades.filter((trade) => trade.tokenOut !== SOL_MINT);
}

export type TokenMetadata = Record<
  string,
  { usdPrice?: number; symbol?: string }
>;

export interface TotalPnlResult {
  totalPnl: number;
  totalPnlPercent: number;
  totalDrawdown: number;
}

export function computeTotalPnl(
  copierTrades: Trade[],
  masterTrades: Trade[],
  activePositions: PositionData[],
  metadata: TokenMetadata,
  solPrice: number,
): TotalPnlResult {
  let pnl = 0;
  let entryValue = 0;

  for (const trade of [...copierTrades, ...masterTrades]) {
    const amtIn = toNumber(trade.amountInDecimal);
    const amtOut = toNumber(trade.amountOutDecimal);
    const pOut = metadata[trade.tokenOut]?.usdPrice || 0;
    const oracle =
      trade.oraclePrice && trade.oraclePrice > 0 ? trade.oraclePrice : 0;
    const isBuy = trade.tokenIn === SOL_MINT || trade.tokenIn === USDC_MINT;

    if (isBuy && pOut > 0 && oracle > 0) {
      const tradePnl = amtOut * (pOut - oracle);
      pnl += tradePnl;
      entryValue += amtOut * oracle;
    } else if (isBuy && pOut > 0 && amtIn > 0 && amtOut > 0) {
      const ePrice = (amtIn * solPrice) / amtOut;
      const tradePnl = amtOut * (pOut - ePrice);
      pnl += tradePnl;
      entryValue += amtOut * ePrice;
    } else if (!isBuy && pOut > 0 && oracle > 0) {
      const eVal = amtIn * oracle;
      const cVal = amtOut * pOut;
      pnl += cVal - eVal;
      entryValue += eVal;
    }
  }

  for (const pos of activePositions) {
    const posMint = pos.assetMint;
    const posCurrent = metadata[posMint]?.usdPrice || 0;
    const posEntry = pos.entryPrice / 1_000_000;
    const posSize = pos.size;
    if (posEntry > 0 && posCurrent > 0 && posSize > 0) {
      const posPnl = (posCurrent - posEntry) * posSize;
      pnl += posPnl;
      entryValue += posEntry * posSize;
    }
  }

  return {
    totalPnl: pnl,
    totalPnlPercent: entryValue > 0 ? (pnl / entryValue) * 100 : 0,
    totalDrawdown:
      pnl < 0 && entryValue > 0 ? Math.abs((pnl / entryValue) * 100) : 0,
  };
}

function toNumber(val: unknown): number {
  if (typeof val === "number") return val;
  if (typeof val === "string") return parseFloat(val);
  return 0;
}
