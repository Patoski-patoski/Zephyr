// zephyr-indexer/src/tests/services/OHLCService.test.ts

import { ohlcService } from "../../services/OHLCService";
import { prisma, CandleInterval } from "@zephyr/db";
import { Decimal } from "@prisma/client/runtime/client";

// ─── Mocks ────────────────────────────────────────────────────────────────────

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
    },
  };
});

jest.mock("@zephyr/db", () => {
  return {
    prisma: {
      candle: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    },
    CandleInterval: {
      S1: "S1",
      S5: "S5",
      M1: "M1",
      M5: "M5",
      M15: "M15",
      H1: "H1",
      D1: "D1",
    },
  };
});

// Mock fetch for pushUpdate
global.fetch = jest.fn().mockResolvedValue({ ok: true });

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("OHLCService", () => {
  const PAIR = "SOL/USDC";
  const PRICE = new Decimal(150.5);
  const VOLUME = new Decimal(1000);
  const TIMESTAMP = new Date("2026-03-23T10:00:02Z");

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("recordTrade", () => {
    it("creates a new candle if one does not exist for the bucket", async () => {
      (prisma.candle.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.candle.create as jest.Mock).mockImplementation(({ data }) =>
        Promise.resolve({ ...data, id: "c-1" }),
      );

      await ohlcService.recordTrade({
        pair: PAIR,
        price: PRICE,
        volumeUsd: VOLUME,
        timestamp: TIMESTAMP,
      });

      // 7 intervals = 7 calls to findUnique and 7 calls to create
      expect(prisma.candle.findUnique).toHaveBeenCalledTimes(7);
      expect(prisma.candle.create).toHaveBeenCalledTimes(7);

      // Verify S1 bucket
      expect(prisma.candle.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            interval: CandleInterval.S1,
            timestamp: new Date("2026-03-23T10:00:02Z"),
            open: PRICE,
          }),
        }),
      );

      // Verify M1 bucket (should be at 10:00:00)
      expect(prisma.candle.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            interval: CandleInterval.M1,
            timestamp: new Date("2026-03-23T10:00:00Z"),
          }),
        }),
      );

      expect(global.fetch).toHaveBeenCalledTimes(7);
    });

    it("updates an existing candle if bucket already exists", async () => {
      const existingCandle = {
        id: "c-1",
        pair: PAIR,
        interval: CandleInterval.M1,
        timestamp: new Date("2026-03-23T10:00:00Z"),
        open: new Decimal(149),
        high: new Decimal(151),
        low: new Decimal(148),
        close: new Decimal(150),
        volume: new Decimal(5000),
      };

      (prisma.candle.findUnique as jest.Mock).mockResolvedValue(existingCandle);
      (prisma.candle.update as jest.Mock).mockImplementation(({ data }) =>
        Promise.resolve({ ...existingCandle, ...data }),
      );

      await ohlcService.recordTrade({
        pair: PAIR,
        price: PRICE, // 150.5
        volumeUsd: VOLUME, // 1000
        timestamp: TIMESTAMP,
      });

      expect(prisma.candle.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "c-1" },
          data: expect.objectContaining({
            high: new Decimal(151), // price 150.5 is not higher than 151
            low: new Decimal(148), // price 150.5 is not lower than 148
            close: PRICE,
            volume: new Decimal(6000), // 5000 + 1000
          }),
        }),
      );
    });
  });
});
