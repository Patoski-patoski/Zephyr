import dotenv from "dotenv";
import { analyticsAggregationService } from "./services/AnnalyticsAggregationService";
import { logger } from "@zephyr/core";

dotenv.config();

async function start() {
  logger.info("📊 Starting Zephyr Analytics Service...");

  analyticsAggregationService.start();

  logger.info("✅ Zephyr Analytics Service running");

  process.on("SIGINT", () => {
    analyticsAggregationService.stop();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    analyticsAggregationService.stop();
    process.exit(0);
  });
}

start().catch((err) => {
  logger.error("Fatal analytics startup error", err);
  process.exit(1);
});