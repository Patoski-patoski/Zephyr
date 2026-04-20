// zephyr-backend/src/tests/services/OraclePriceService.test.ts

import { oraclePriceService } from "../../services/OraclePriceService";
import { pythPriceService } from "../../services/PythPriceService";
import { prisma } from "@zephyr/db";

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

jest.mock("@zephyr/db", () => ({
  prisma: {
    candle: {
      findFirst: jest.fn(),
    },
  },
  CandleInterval: {
    M1: "M1",
  },
}));

jest.mock("../../services/PythPriceService", () => ({
  pythPriceService: {
    getPriceBySymbol: jest.fn(),
  },
}));

// Mock global fetch
global.fetch = jest.fn();

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("OraclePriceService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("getLatestPrice", () => {
    it("returns price 150.00 for SOL/USDC from Pyth", async () => {
      (pythPriceService.getPriceBySymbol as jest.Mock).mockResolvedValue({
        price: 150.00,
        timestamp: 123456789,
      });

      const result = await oraclePriceService.getLatestPrice("SOL/USDC");
      expect(result.price).toBe(150.00);
      expect(result.timestamp).toBe(123456789);
      expect(pythPriceService.getPriceBySymbol).toHaveBeenCalledWith("SOL");
    });

    it("falls back to Jupiter if Pyth fails", async () => {
      (pythPriceService.getPriceBySymbol as jest.Mock).mockResolvedValue(null);
      (global.fetch as jest.Mock).mockResolvedValue({
        json: jest.fn().mockResolvedValue([{ usdPrice: 140.00 }]),
      });

      const result = await oraclePriceService.getLatestPrice("SOL/USDC");
      expect(result.price).toBe(140.00);
      expect(global.fetch).toHaveBeenCalled();
    });

    it("returns price 0 for unknown pair if all sources fail", async () => {
      (pythPriceService.getPriceBySymbol as jest.Mock).mockResolvedValue(null);
      (global.fetch as jest.Mock).mockResolvedValue({
        json: jest.fn().mockResolvedValue([]),
      });
      (prisma.candle.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await oraclePriceService.getLatestPrice("UNKNOWN/PAIR");
      expect(result.price).toBe(0);
    });
  });
});
