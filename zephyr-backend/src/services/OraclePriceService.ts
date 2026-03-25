// zephyr-backend/src/services/OraclePriceService.ts

import { logger } from "@zephyr/core";

const log = logger.child({ module: "OraclePriceService" });

class OraclePriceService {
  /**
   * Fetches the latest price for a given pair from an Oracle (Pyth/Switchboard).
   *
   * Current implementation is a mock that returns a fixed price.
   * Milestone 4 goal: Integrate with Pyth or Switchboard on-chain accounts.
   */
  async getLatestPrice(pair: string): Promise<{ price: number; timestamp: number }> {
    log.debug("Fetching latest oracle price", { pair });

    // Mock implementation
    if (pair === "SOL/USDC") {
      return {
        price: 150.0,
        timestamp: Math.floor(Date.now() / 1000),
      };
    }

    return {
      price: 0,
      timestamp: Math.floor(Date.now() / 1000),
    };
  }
}

export const oraclePriceService = new OraclePriceService();
