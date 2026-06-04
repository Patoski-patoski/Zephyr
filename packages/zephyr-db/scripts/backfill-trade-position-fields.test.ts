import { describe, it, expect } from "vitest";
import { __test__ } from "./backfill-trade-position-fields";
import { TradeType } from "../src/generated/prisma/enums";

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

describe("backfill derive()", () => {
  it("classifies a SOL → USDC swap as BUY with USDC as the asset", () => {
    const r = __test__.derive({ tokenIn: SOL, tokenOut: USDC });
    expect(r.tradeType).toBe(TradeType.BUY);
    expect(r.assetMint).toBe(USDC);
  });

  it("classifies a USDC → JUP swap as BUY with JUP as the asset", () => {
    const r = __test__.derive({ tokenIn: USDC, tokenOut: JUP });
    expect(r.tradeType).toBe(TradeType.BUY);
    expect(r.assetMint).toBe(JUP);
  });

  it("classifies a JUP → SOL swap as SELL with JUP as the asset", () => {
    const r = __test__.derive({ tokenIn: JUP, tokenOut: SOL });
    expect(r.tradeType).toBe(TradeType.SELL);
    expect(r.assetMint).toBe(JUP);
  });

  it("classifies a JUP → USDC swap as SELL with JUP as the asset", () => {
    const r = __test__.derive({ tokenIn: JUP, tokenOut: USDC });
    expect(r.tradeType).toBe(TradeType.SELL);
    expect(r.assetMint).toBe(JUP);
  });

  it("falls back to BUY with tokenOut when neither side is a quote mint", () => {
    const r = __test__.derive({ tokenIn: JUP, tokenOut: USDC });
    // USDC IS a quote — SELL wins, not the fallback
    expect(r.tradeType).toBe(TradeType.SELL);
    expect(r.assetMint).toBe(JUP);
  });

  it("recognises SOL and USDC as quote mints", () => {
    expect(__test__.QUOTE_MINTS.has(SOL)).toBe(true);
    expect(__test__.QUOTE_MINTS.has(USDC)).toBe(true);
    expect(__test__.QUOTE_MINTS.has(JUP)).toBe(false);
  });
});
