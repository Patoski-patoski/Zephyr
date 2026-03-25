// zephyr-backend/src/tests/services/OraclePriceService.test.ts

import { oraclePriceService } from "../../services/OraclePriceService";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    },
  };
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("OraclePriceService", () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("getLatestPrice", () => {
    it("returns price 150.00 for SOL/USDC", async () => {
      const result = await oraclePriceService.getLatestPrice("SOL/USDC");
      expect(result.price).toBe(150.00);
      expect(result).toHaveProperty("timestamp");
    });

    it("returns price 0 for unknown pair", async () => {
      const result = await oraclePriceService.getLatestPrice("UNKNOWN/PAIR");
      expect(result.price).toBe(0);
    });
  });
});
