import { describe, it, expect } from "vitest";
import {
  sumSolBalance,
  lamportsToSol,
  tokenAmountToSol,
  WSOL_MINT,
} from "./vaultBalance";

describe("lamportsToSol", () => {
  it("converts lamports to SOL", () => {
    expect(lamportsToSol(1_000_000_000)).toBe(1);
    expect(lamportsToSol(500_000_000)).toBe(0.5);
    expect(lamportsToSol(0)).toBe(0);
  });
});

describe("tokenAmountToSol", () => {
  it("converts raw SPL token amount to decimal using decimals", () => {
    // wSOL has 9 decimals
    expect(tokenAmountToSol("1000000000", 9)).toBe(1);
    expect(tokenAmountToSol("30681857", 9)).toBeCloseTo(0.030681857, 9);
  });
});

describe("sumSolBalance", () => {
  it("returns native SOL balance when wSOL is null", () => {
    // 0.5 SOL native, no wSOL ATA
    expect(sumSolBalance(500_000_000, null)).toBe(0.5);
  });

  it("adds wSOL to native SOL", () => {
    // 0.006 native + 0.030 wSOL = 0.036 SOL
    const total = sumSolBalance(6_002_423, { amount: "30681857", decimals: 9 });
    expect(total).toBeCloseTo(0.03668428, 9);
  });

  it("matches the user-reported case (0.006 native + 0.030 wSOL)", () => {
    const total = sumSolBalance(6_002_423, { amount: "30681857", decimals: 9 });
    expect(total).toBeGreaterThan(0.036);
    expect(total).toBeLessThan(0.037);
  });

  it("handles zero balances on either side", () => {
    expect(sumSolBalance(0, null)).toBe(0);
    expect(
      sumSolBalance(1_000_000_000, { amount: "0", decimals: 9 }),
    ).toBe(1);
  });
});

describe("WSOL_MINT constant", () => {
  it("is the canonical wSOL mint", () => {
    expect(WSOL_MINT.toBase58()).toBe(
      "So11111111111111111111111111111111111111112",
    );
  });
});

