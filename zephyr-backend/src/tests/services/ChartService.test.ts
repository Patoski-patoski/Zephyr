// zephyr-backend/src/tests/services/ChartService.test.ts

import { chartService } from "../../services/ChartService";
import { prisma, CandleInterval } from "@zephyr/db";
import { Decimal } from "@prisma/client/runtime/client";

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

jest.mock("@zephyr/db", () => {
  return {
    prisma: {
      candle: {
        findMany: jest.fn(),
      },
    },
    CandleInterval: {
      M1: "M1",
    },
  };
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("ChartService", () => {
  const PAIR = "SOL/USDC";
  const INTERVAL = CandleInterval.M1;

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: jest.fn(),
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("getCandles", () => {
    it("returns formatted candles in ascending order", async () => {
      const mockCandles = [
        {
          timestamp: new Date("2026-03-23T10:01:00Z"),
          open: new Decimal(151),
          high: new Decimal(152),
          low: new Decimal(150),
          close: new Decimal(151.5),
          volume: new Decimal(2000),
        },
        {
          timestamp: new Date("2026-03-23T10:00:00Z"),
          open: new Decimal(150),
          high: new Decimal(151),
          low: new Decimal(149),
          close: new Decimal(150.5),
          volume: new Decimal(1000),
        },
      ];

      (prisma.candle.findMany as jest.Mock).mockResolvedValue(mockCandles);

      const result = await chartService.getCandles({ pair: PAIR, interval: INTERVAL });

      expect(prisma.candle.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { pair: PAIR, interval: INTERVAL },
          orderBy: { timestamp: "desc" },
        }),
      );

      expect(result).toHaveLength(2);
      // Verify ascending order (reverse of DB result)
      expect(result[0].time).toBe(Math.floor(new Date("2026-03-23T10:00:00Z").getTime() / 1000));
      expect(result[1].time).toBe(Math.floor(new Date("2026-03-23T10:01:00Z").getTime() / 1000));
      expect(typeof result[0].open).toBe("number");
      expect(result[0].open).toBe(150);
    });
  });
});
