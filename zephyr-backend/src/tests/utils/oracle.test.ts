// backend/tests/utils/oracle.test.ts

import { hermesToMicroUsd, microUsdToDisplay, fetchPythPrice } from "@zephyr/core";

// ─── Mock fetch globally ──────────────────────────────────────────────────────

const mockFetch = jest.fn();
global.fetch = mockFetch as unknown as typeof fetch;

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        debug: jest.fn(),
      }),
      debug: jest.fn(),
    },
  };
});

// ─── hermesToMicroUsd ─────────────────────────────────────────────────────────

describe("hermesToMicroUsd", () => {
  // Convention: micro-USD = 1_000_000 equals $1.00

  it("converts correctly when effective exponent is 0 (expo = -6)", () => {
    // price=1_000_000, expo=-6 → effectiveExpo=0 → 1_000_000 * 1 = 1_000_000 ($1)
    expect(hermesToMicroUsd(1_000_000n, -6)).toBe(1_000_000n);
  });

  it("divides when effective exponent is negative (typical Pyth case)", () => {
    // SOL example: price=6_700_000_000, expo=-8 → effectiveExpo=-2 → 6_700_000_000 / 100 = 67_000_000 ($67)
    expect(hermesToMicroUsd(6_700_000_000n, -8)).toBe(67_000_000n);
  });

  it("multiplies when effective exponent is positive", () => {
    // price=100, expo=-4 → effectiveExpo=2 → 100 * 100 = 10_000 ($0.01)
    expect(hermesToMicroUsd(100n, -4)).toBe(10_000n);
  });

  it("returns 0 for a zero price", () => {
    expect(hermesToMicroUsd(0n, -8)).toBe(0n);
  });

  it("handles BTC-level large prices correctly", () => {
    // BTC ~$67,000: Pyth raw = 6_700_000_000 with expo -8
    const result = hermesToMicroUsd(6_700_000_000n, -8);
    expect(result).toBe(67_000_000n); // $67 in micro-USD
  });

  it("handles very small prices (stable coins ~$1)", () => {
    // USDC: Pyth raw = 99_990_000, expo = -8 → 99_990_000 / 100 = 999_900 micro-USD (~$1)
    const result = hermesToMicroUsd(99_990_000n, -8);
    expect(result).toBe(999_900n);
  });

  it("is consistent with the on-chain formula for SOL at $150", () => {
    // $150 SOL: raw = 15_000_000_000, expo = -8 → effectiveExpo = -2
    // → 15_000_000_000 / 100 = 150_000_000 micro-USD
    expect(hermesToMicroUsd(15_000_000_000n, -8)).toBe(150_000_000n);
  });
});

// ─── microUsdToDisplay ────────────────────────────────────────────────────────

describe("microUsdToDisplay", () => {
  it("formats $1.00 correctly", () => {
    expect(microUsdToDisplay(1_000_000n)).toBe("$1.00");
  });

  it("formats $67.00 correctly", () => {
    expect(microUsdToDisplay(67_000_000n)).toBe("$67.00");
  });

  it("formats $150.00 correctly", () => {
    expect(microUsdToDisplay(150_000_000n)).toBe("$150.00");
  });

  it("formats $0.00 for zero", () => {
    expect(microUsdToDisplay(0n)).toBe("$0.00");
  });

  it("shows two decimal places (rounds down — no rounding, truncates)", () => {
    // 1_500_001 micro-USD = $1.500001 → truncated to $1.50
    expect(microUsdToDisplay(1_500_001n)).toBe("$1.50");
  });

  it("formats cents correctly — $0.50", () => {
    expect(microUsdToDisplay(500_000n)).toBe("$0.50");
  });

  it("formats large values (Bitcoin ~$67,000)", () => {
    expect(microUsdToDisplay(67_000_000_000n)).toBe("$67000.00");
  });
});

// ─── fetchPythPrice ───────────────────────────────────────────────────────────

describe("fetchPythPrice", () => {
  const FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
  const NOW = Math.floor(Date.now() / 1000);

  function mockSuccess(price: string, conf: string, expo: number, publishTime = NOW) {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        parsed: [
          {
            id: FEED_ID,
            price: { price, conf, expo, publish_time: publishTime },
          },
        ],
      }),
    });
  }

  beforeEach(() => {
    mockFetch.mockReset();
  });

  it("returns a valid OraclePrice for a fresh SOL/USD price", async () => {
    // SOL at ~$150: 15_000_000_000 * 10^-8 = 150 USD
    mockSuccess("15000000000", "500000", -8, NOW);

    const result = await fetchPythPrice(`0x${FEED_ID}`);

    expect(result.feedId).toBe(FEED_ID);
    expect(result.publishTime).toBe(NOW);
    expect(typeof result.microUsd).toBe("bigint");
    expect(result.microUsd).toBe(150_000_000n); // $150.00
  });

  it("strips the 0x prefix from the feed ID", async () => {
    mockSuccess("10000000000", "100000", -8, NOW);

    const result = await fetchPythPrice(`0x${FEED_ID}`);
    expect(result.feedId).toBe(FEED_ID); // no 0x
  });

  it("accepts a feed ID without 0x prefix", async () => {
    mockSuccess("10000000000", "100000", -8, NOW);

    const result = await fetchPythPrice(FEED_ID);
    expect(result.feedId).toBe(FEED_ID);
  });

  it("throws when the Hermes API returns a non-OK status", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500, statusText: "Server Error" });

    await expect(fetchPythPrice(FEED_ID)).rejects.toThrow(/Hermes API error/);
  });

  it("throws when no parsed data is returned", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ parsed: [] }) });

    await expect(fetchPythPrice(FEED_ID)).rejects.toThrow(/No price data/);
  });

  it("throws when the price is stale (>60s old)", async () => {
    const staleTime = NOW - 120; // 2 minutes old
    mockSuccess("15000000000", "500000", -8, staleTime);

    await expect(fetchPythPrice(FEED_ID)).rejects.toThrow(/stale/i);
  });

  it("throws when confidence interval is too wide (>1% of price)", async () => {
    // Price = 100_000_000, Conf = 2_000_000 → confRatio = 200bps > 100bps cap
    mockSuccess("100000000", "2000000", -8, NOW);

    await expect(fetchPythPrice(FEED_ID)).rejects.toThrow(/confidence too wide/i);
  });

  it("throws when the price is zero", async () => {
    mockSuccess("0", "0", -8, NOW);

    await expect(fetchPythPrice(FEED_ID)).rejects.toThrow(/zero/i);
  });

  it("throws when fetch itself throws (network error)", async () => {
    mockFetch.mockRejectedValueOnce(new Error("network failure"));

    await expect(fetchPythPrice(FEED_ID)).rejects.toThrow("network failure");
  });
});
