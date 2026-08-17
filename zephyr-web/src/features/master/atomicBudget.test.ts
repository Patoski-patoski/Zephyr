import { describe, it, expect } from "vitest";
import {
  MAX_COMPUTE_UNITS_PER_TX,
  CU_HEADROOM,
  DEFAULT_BASE_ROUTE_CU,
  DEFAULT_PER_COPIER_CU,
  estimateMaxAtomicCopiers,
  computeAtomicCuLimit,
  shouldUseAtomicExecution,
  recommendedAtomicThreshold,
} from "./atomicBudget";

describe("estimateMaxAtomicCopiers", () => {
  it("uses the env-calibratable defaults to bound the fan-out", () => {
    const expected = Math.floor(
      (MAX_COMPUTE_UNITS_PER_TX - CU_HEADROOM - DEFAULT_BASE_ROUTE_CU) /
        DEFAULT_PER_COPIER_CU,
    );
    expect(estimateMaxAtomicCopiers()).toBe(expected);
    expect(expected).toBeGreaterThanOrEqual(25);
  });

  it("scales the fan-out with the base route compute cost", () => {
    expect(
      estimateMaxAtomicCopiers({ baseRouteCU: 200_000, perCopierCU: 30_000 }),
    ).toBe(Math.floor((1_400_000 - CU_HEADROOM - 200_000) / 30_000));
  });

  it("returns zero when the per-copier cost is not positive", () => {
    expect(estimateMaxAtomicCopiers({ perCopierCU: 0 })).toBe(0);
  });

  it("respects a custom compute budget", () => {
    expect(
      estimateMaxAtomicCopiers({ cuBudget: 1_000_000, baseRouteCU: 300_000, perCopierCU: 100_000 }),
    ).toBe(Math.floor((1_000_000 - CU_HEADROOM - 300_000) / 100_000));
  });
});

describe("computeAtomicCuLimit", () => {
  it("returns the requested budget capped at the per-transaction maximum", () => {
    expect(
      computeAtomicCuLimit({ copierCount: 100, baseRouteCU: 500_000, perCopierCU: 30_000 }),
    ).toBe(1_400_000);
  });

  it("returns only what a 10-copier fan-out needs", () => {
    expect(
      computeAtomicCuLimit({ copierCount: 10, baseRouteCU: 500_000, perCopierCU: 30_000 }),
    ).toBe(500_000 + 30_000 * 10 + CU_HEADROOM);
  });

  it("requests only what a small fan-out needs", () => {
    expect(
      computeAtomicCuLimit({ copierCount: 1, baseRouteCU: 200_000, perCopierCU: 30_000 }),
    ).toBe(200_000 + 30_000 + CU_HEADROOM);
  });

  it("floors at the 200k minimum", () => {
    expect(
      computeAtomicCuLimit({ copierCount: 0, baseRouteCU: 10_000, perCopierCU: 10_000 }),
    ).toBe(200_000);
  });
});

describe("shouldUseAtomicExecution", () => {
  it("never uses atomic fan-out with zero copiers", () => {
    expect(
      shouldUseAtomicExecution({ activeCopierCount: 0, atomicThreshold: 25 }),
    ).toBe(false);
  });

  it("uses atomic fan-out when within threshold and compute capacity", () => {
    expect(
      shouldUseAtomicExecution({ activeCopierCount: 20, atomicThreshold: 25, maxAtomicCopiers: 28 }),
    ).toBe(true);
  });

  it("falls back when the on-chain threshold is exceeded", () => {
    expect(
      shouldUseAtomicExecution({ activeCopierCount: 30, atomicThreshold: 25, maxAtomicCopiers: 28 }),
    ).toBe(false);
  });

  it("falls back when the fan-out would exceed the compute budget", () => {
    expect(
      shouldUseAtomicExecution({ activeCopierCount: 20, atomicThreshold: 25, maxAtomicCopiers: 15 }),
    ).toBe(false);
  });
});

describe("recommendedAtomicThreshold", () => {
  it("auto-derives from the CU-estimated capacity minus a safety margin", () => {
    const capacity = estimateMaxAtomicCopiers();
    const rec = recommendedAtomicThreshold();
    expect(rec).toBeGreaterThanOrEqual(0);
    expect(rec).toBeLessThan(capacity);
    expect(Number.isInteger(rec)).toBe(true);
  });

  it("scales with the calibrated route/copier CU", () => {
    // Heavier route -> fewer copiers fit -> lower recommended threshold.
    const recLight = recommendedAtomicThreshold({
      baseRouteCU: 200_000,
      perCopierCU: 30_000,
    });
    const recHeavy = recommendedAtomicThreshold({
      baseRouteCU: 1_000_000,
      perCopierCU: 30_000,
    });
    expect(recHeavy).toBeLessThan(recLight);
  });

  it("never goes negative even for pathologically heavy routes", () => {
    expect(
      recommendedAtomicThreshold({
        baseRouteCU: 2_000_000,
        perCopierCU: 1_000_000,
      }),
    ).toBe(0);
  });
});
