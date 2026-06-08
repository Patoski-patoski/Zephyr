import { describe, it, expect } from "vitest";
import {
  computeOpenPositions,
  computeTotalPnl,
  type TokenMetadata,
} from "./positions";
import type { Trade } from "../../../../trades/useTrades";
import type { PositionData } from "../../../../master/useUserVaults";

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

let idCounter = 0;
function makeTrade(overrides: Partial<Trade> & { executedAt: string }): Trade {
  idCounter += 1;
  const { executedAt, ...rest } = overrides;
  return {
    id: `trade-${idCounter}`,
    signature: `sig-${idCounter}`,
    vaultPda: "vault-1",
    vaultType: "MASTER",
    tokenIn: SOL,
    tokenOut: USDC,
    tokenInSymbol: undefined,
    tokenOutSymbol: undefined,
    amountInRaw: "0",
    amountOutRaw: "0",
    amountInDecimal: 0,
    amountOutDecimal: 0,
    slippage: 0,
    oraclePrice: null,
    status: "CONFIRMED",
    ...rest,
    executedAt,
  };
}

function makePosition(overrides: Partial<PositionData>): PositionData {
  return {
    positionId: 0,
    assetMint: USDC,
    state: "open",
    entryPrice: 0,
    size: 0,
    realizedProfit: 0,
    profitTaken: false,
    openedAt: 0,
    lastUpdated: 0,
    ...overrides,
  };
}

describe("computeOpenPositions", () => {
  it("returns empty when there are no trades", () => {
    expect(computeOpenPositions([], [])).toEqual([]);
  });

  it("shows a single opening trade (SOL -> USDC) as a position card", () => {
    const buy = makeTrade({
      executedAt: "2026-05-01T00:00:00Z",
      tokenIn: SOL,
      tokenOut: USDC,
    });
    const result = computeOpenPositions([], [buy]);
    expect(result).toHaveLength(1);
    expect(result[0].role).toBe("master");
    expect(result[0].tokenOut).toBe(USDC);
  });

  it("hides a closing trade (USDC -> SOL) entirely", () => {
    const sell = makeTrade({
      executedAt: "2026-05-01T00:00:00Z",
      tokenIn: USDC,
      tokenOut: SOL,
    });
    expect(computeOpenPositions([], [sell])).toEqual([]);
  });

  it("preserves the opening trade when a later closing trade exists", () => {
    const buy = makeTrade({
      executedAt: "2026-05-01T00:00:00Z",
      tokenIn: SOL,
      tokenOut: USDC,
    });
    const sell = makeTrade({
      executedAt: "2026-05-02T00:00:00Z",
      tokenIn: USDC,
      tokenOut: SOL,
    });
    const result = computeOpenPositions([], [buy, sell]);
    expect(result).toHaveLength(1);
    expect(result[0].tokenOut).toBe(USDC);
  });

  it("renders every opening trade as its own card, even when several buy the same asset", () => {
    // Mirrors the user scenario: SOL -> USDC, SOL -> USDC, USDC -> SOL, SOL -> TRUMP
    const t1 = makeTrade({
      executedAt: "2026-05-01T00:00:00Z",
      tokenIn: SOL,
      tokenOut: USDC,
    });
    const t2 = makeTrade({
      executedAt: "2026-05-01T00:00:01Z",
      tokenIn: SOL,
      tokenOut: USDC,
    });
    const t3 = makeTrade({
      executedAt: "2026-05-01T00:00:02Z",
      tokenIn: USDC,
      tokenOut: SOL,
    });
    const t4 = makeTrade({
      executedAt: "2026-05-01T00:00:03Z",
      tokenIn: SOL,
      tokenOut: BONK,
    });
    const result = computeOpenPositions([], [t1, t2, t3, t4]);
    expect(result).toHaveLength(3);
    expect(result.map((t) => t.signature)).toEqual([
      t1.signature,
      t2.signature,
      t4.signature,
    ]);
  });

  it("returns master and copier opening trades together", () => {
    const masterBuy = makeTrade({
      executedAt: "2026-05-01T00:00:00Z",
      vaultPda: "master-vault",
      tokenIn: SOL,
      tokenOut: USDC,
    });
    const copierBuy = makeTrade({
      executedAt: "2026-05-01T00:00:00Z",
      vaultPda: "copier-vault",
      vaultType: "COPIER",
      tokenIn: SOL,
      tokenOut: BONK,
    });
    const result = computeOpenPositions([copierBuy], [masterBuy]);
    expect(result).toHaveLength(2);
    const tokens = result.map((t) => t.tokenOut).sort();
    expect(tokens).toEqual([BONK, USDC].sort());
  });

  it("handles trades supplied in non-chronological order", () => {
    const buy = makeTrade({
      executedAt: "2026-05-01T00:00:00Z",
      tokenIn: SOL,
      tokenOut: USDC,
    });
    const sell = makeTrade({
      executedAt: "2026-05-02T00:00:00Z",
      tokenIn: USDC,
      tokenOut: SOL,
    });
    const result = computeOpenPositions([], [sell, buy]);
    expect(result).toHaveLength(1);
    expect(result[0].tokenOut).toBe(USDC);
  });

  it("includes trades of every status (filtering is the caller's responsibility)", () => {
    const failed = makeTrade({
      executedAt: "2026-05-01T00:00:00Z",
      tokenIn: SOL,
      tokenOut: USDC,
      status: "FAILED",
    });
    const pending = makeTrade({
      executedAt: "2026-05-02T00:00:00Z",
      tokenIn: SOL,
      tokenOut: BONK,
      status: "PENDING",
    });
    const result = computeOpenPositions([], [failed, pending]);
    expect(result).toHaveLength(2);
  });
});

describe("computeTotalPnl", () => {
  const SOL_PRICE = 150;
  const meta: TokenMetadata = {
    [SOL]: { usdPrice: SOL_PRICE, symbol: "SOL" },
    [USDC]: { usdPrice: 1, symbol: "USDC" },
    [BONK]: { usdPrice: 0.00002, symbol: "BONK" },
  };

  it("returns zero when no trades and no active positions", () => {
    expect(computeTotalPnl([], [], [], meta, SOL_PRICE)).toEqual({
      totalPnl: 0,
      totalPnlPercent: 0,
      totalDrawdown: 0,
    });
  });

  it("computes a profitable buy using oracle price", () => {
    // Bought 100 USDC at oracle $0.99; current $1.00 → +$1
    const buy = makeTrade({
      executedAt: "2026-05-01T00:00:00Z",
      tokenIn: SOL,
      tokenOut: USDC,
      amountInDecimal: 0.66,
      amountOutDecimal: 100,
      oraclePrice: 0.99,
    });
    const result = computeTotalPnl([], [buy], [], meta, SOL_PRICE);
    expect(result.totalPnl).toBeCloseTo(1, 5);
  });

  it("aggregates PnL across multiple active positions in the same vault", () => {
    // 100 USDC @ entry $0.90 → now $1.00 = +$10
    const usdcPos = makePosition({
      assetMint: USDC,
      state: "open",
      entryPrice: 900_000, // $0.90 in 1e6 scaled
      size: 100,
    });
    // 1M BONK @ entry $0.00003 → now $0.00002 = -$10
    const bonkPos = makePosition({
      assetMint: BONK,
      state: "partialClosed",
      entryPrice: 30, // $0.00003 in 1e6 scaled
      size: 1_000_000,
    });
    const result = computeTotalPnl([], [], [usdcPos, bonkPos], meta, SOL_PRICE);
    expect(result.totalPnl).toBeCloseTo(0, 5);
  });

  it("ignores positions with zero entry / current / size", () => {
    // Caller is expected to pre-filter (LiveTrade already excludes closed + zero-mint slots).
    // The function only skips positions where any of the three inputs is 0.
    const active = makePosition({
      assetMint: USDC,
      state: "open",
      entryPrice: 1_000_000, // $1.00
      size: 50,
    });
    const zeroEntry = makePosition({
      assetMint: USDC,
      state: "open",
      entryPrice: 0,
      size: 50,
    });
    const result = computeTotalPnl(
      [],
      [],
      [active, zeroEntry],
      meta,
      SOL_PRICE,
    );
    // Only the active USDC slot contributes: (1.00 - 1.00) * 50 = 0
    expect(result.totalPnl).toBeCloseTo(0, 5);
  });

  it("reports drawdown as a positive percentage when total PnL is negative", () => {
    const losingPos = makePosition({
      assetMint: BONK,
      state: "open",
      entryPrice: 100, // $0.0001
      size: 1_000_000,
    });
    const result = computeTotalPnl([], [], [losingPos], meta, SOL_PRICE);
    expect(result.totalPnl).toBeLessThan(0);
    expect(result.totalDrawdown).toBeGreaterThan(0);
    expect(result.totalPnlPercent).toBeLessThan(0);
  });

  it("sums trade PnL and position PnL together", () => {
    // SELL: spent 1M BONK @ oracle $0.00003, received 2 SOL
    const sell = makeTrade({
      executedAt: "2026-05-01T00:00:00Z",
      tokenIn: BONK,
      tokenOut: SOL,
      amountInDecimal: 1_000_000,
      amountOutDecimal: 2,
      oraclePrice: 0.00003,
    });
    // Active USDC position: 100 USDC @ $0.80 entry, now $1.00
    const gainer = makePosition({
      assetMint: USDC,
      state: "open",
      entryPrice: 800_000,
      size: 100,
    });
    const result = computeTotalPnl([], [sell], [gainer], meta, SOL_PRICE);
    // Trade PnL (sell): (2 * 150) - (1_000_000 * 0.00003) = 300 - 30 = 270
    // Position PnL: (1 - 0.80) * 100 = 20
    // Total: 290
    expect(result.totalPnl).toBeCloseTo(290, 5);
  });
});
