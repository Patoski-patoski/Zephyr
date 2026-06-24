import dotenv from "dotenv";
import { analyticsAggregationService } from "./services/AnalyticsAggregationService";
import { startHealthCheckServer } from "./health";
import { logger } from "@zephyr/core";

dotenv.config();

async function start() {
  logger.info("📊 Starting Zephyr Analytics Service...");

  analyticsAggregationService.start();

  const healthServer = startHealthCheckServer(3002);

  logger.info("✅ Zephyr Analytics Service running");

  const shutdown = () => {
    analyticsAggregationService.stop();
    healthServer.close();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  logger.error("Fatal analytics startup error", err);
  process.exit(1);
});
