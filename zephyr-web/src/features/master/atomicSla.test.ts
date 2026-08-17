import { describe, it, expect, vi, afterEach } from "vitest";
import {
  TOP_TOKENS,
  getSlaTokens,
  getAtomicSlaStatus,
  isAtomicSlaMint,
  isAtomicSlaPair,
} from "./atomicSla";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SOL = "So11111111111111111111111111111111111111112";
const UNKNOWN_MINT = "9fELFpXvK4nvQyR1HVpPguWU4T9hSFGnq9A8eHmE4aeJ";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("TOP_TOKENS", () => {
  it("contains only unique mints (whitelist integrity)", () => {
    const mints = TOP_TOKENS.map((t) => t.mint);
    expect(new Set(mints).size).toBe(mints.length);
  });

  it("contains only base58 Solana pubkeys", () => {
    for (const t of TOP_TOKENS) {
      // mainnet mints encode 32 bytes in base58 (32-44 chars); must not be empty.
      expect(t.mint.length).toBeGreaterThanOrEqual(32);
      expect(t.mint.length).toBeLessThanOrEqual(44);
      // base58 alphabet (no 0OIl)
      expect(t.mint).toMatch(/^[1-9A-HJ-NP-Za-km-z]+$/);
      expect(t.symbol.length).toBeGreaterThan(0);
    }
  });

  it("includes the canonical majors (SOL, USDC, JUP)", () => {
    const symbols = TOP_TOKENS.map((t) => t.symbol);
    expect(symbols).toContain("SOL");
    expect(symbols).toContain("USDC");
    expect(symbols).toContain("JUP");
  });
});

describe("getSlaTokens", () => {
  it("defaults to TOP_TOKENS when no env override is set", () => {
    expect(getSlaTokens()).toEqual(TOP_TOKENS);
  });

  it("extends the list with VITE_ATOMIC_SLA_TOKENS JSON", () => {
    vi.stubEnv(
      "VITE_ATOMIC_SLA_TOKENS",
      JSON.stringify([{ symbol: "XKCD", mint: "9fELFpXvK4nvQyR1HVpPguWU4T9hSFGnq9A8eHmE4aeJ" }]),
    );
    const tokens = getSlaTokens();
    expect(tokens).toHaveLength(TOP_TOKENS.length + 1);
    expect(tokens.some((t) => t.symbol === "XKCD")).toBe(true);
  });

  it("ignores invalid JSON env override", () => {
    vi.stubEnv("VITE_ATOMIC_SLA_TOKENS", "not-json{");
    expect(getSlaTokens()).toEqual(TOP_TOKENS);
  });
});

describe("isAtomicSlaMint", () => {
  it("true for a whitelisted mint", () => {
    expect(isAtomicSlaMint(USDC)).toBe(true);
  });

  it("false for an off-list / meme mint", () => {
    expect(isAtomicSlaMint(UNKNOWN_MINT)).toBe(false);
  });

  it("false for empty input", () => {
    expect(isAtomicSlaMint("")).toBe(false);
  });
});

describe("getAtomicSlaStatus / isAtomicSlaPair", () => {
  it("SOL→USDC is SLA-eligible (atomic expected)", () => {
    expect(getAtomicSlaStatus(SOL, USDC)).toBe("ATOMIC_SLA_ELIGIBLE");
    expect(isAtomicSlaPair(SOL, USDC)).toBe(true);
  });

  it("an exotic pair (SOL→meme) is fallback-expected", () => {
    expect(getAtomicSlaStatus(SOL, UNKNOWN_MINT)).toBe("FALLBACK_EXPECTED");
    expect(isAtomicSlaPair(SOL, UNKNOWN_MINT)).toBe(false);
  });

  it("a meme↔meme pair is fallback-expected", () => {
    expect(isAtomicSlaPair(UNKNOWN_MINT, "3mLshHWMQbtPZkmBQ8dy6ajU9vS5NQp9RA8BG9DWvZUJ")).toBe(false);
  });
});