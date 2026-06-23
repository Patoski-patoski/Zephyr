// zephyr-backend/src/tests/routes/chart.test.ts

import express, { Application } from "express";
import request from "supertest";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("../../services/ChartService", () => ({
  chartService: {
    getCandles: jest.fn(),
  },
}));

jest.mock("../../services/OraclePriceService", () => ({
  oraclePriceService: {
    getLatestPrice: jest.fn(),
  },
}));

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    },
  };
});

// Import services and router after mocks
import chartRouter from "../../routes/chart";
import { chartService } from "../../services/ChartService";
import { oraclePriceService } from "../../services/OraclePriceService";

// ─── App setup ────────────────────────────────────────────────────────────────

function buildApp(): Application {
  const app = express();
  app.use(express.json());
  app.use("/api", chartRouter);
  return app;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("Chart Routes", () => {
  let app: Application;

  beforeAll(() => {
    app = buildApp();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe("GET /api/chart", () => {
    it("returns candles on success", async () => {
      (chartService.getCandles as jest.Mock).mockResolvedValue([{ time: 123, open: 150 }]);

      const res = await request(app).get("/api/chart?pair=SOL/USDC&interval=M1");

      expect(res.status).toBe(200);
      expect(chartService.getCandles).toHaveBeenCalledWith({
        pair: "SOL/USDC",
        interval: "M1",
        limit: 500,
      });
      expect(res.body.data).toHaveLength(1);
    });

    it("returns 400 if pair is missing", async () => {
      const res = await request(app).get("/api/chart?interval=M1");
      expect(res.status).toBe(400);
    });

    it("returns 200 if interval is not validated (accepts any string)", async () => {
      (chartService.getCandles as jest.Mock).mockResolvedValue([]);
      const res = await request(app).get("/api/chart?pair=SOL/USDC&interval=INVALID");
      expect(res.status).toBe(200);
    });
  });

  describe("GET /api/price", () => {
    it("returns latest oracle price", async () => {
      (oraclePriceService.getLatestPrice as jest.Mock).mockResolvedValue({
        price: 150.0,
        timestamp: 123456789,
      });

      const res = await request(app).get("/api/price?pair=SOL/USDC");

      expect(res.status).toBe(200);
      expect(oraclePriceService.getLatestPrice).toHaveBeenCalledWith("SOL/USDC");
      expect(res.body.data.price).toBe(150.0);
    });
  });
});
