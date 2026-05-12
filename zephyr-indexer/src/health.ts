import http from "http";
import { transactionIngestionQueue } from "./services/TransactionIngestionQueue";
import { eventProcessingQueue } from "./services/EventProcessingQueue";
import { mirrorTradeQueue } from "./services/MirrorTradeQueue";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "HealthCheck" });
const PORT = process.env.INDEXER_HEALTH_PORT || 3005;

/**
 * Lightweight health check server to monitor indexer and queue status.
 */
export function startHealthCheckServer() {
  const server = http.createServer(async (req, res) => {
    if (req.url === "/health") {
      try {
        const [ingestion, processing, mirroring] = await Promise.all([
          transactionIngestionQueue.getStats(),
          eventProcessingQueue.getStats(),
          mirrorTradeQueue.getStats(),
        ]);

        const healthData = {
          status: "healthy",
          timestamp: new Date().toISOString(),
          queues: {
            ingestion,
            processing,
            mirroring,
          },
        };

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(healthData));
      } catch (err: any) {
        log.error("Health check failed", { error: err.message });
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "unhealthy", error: err.message }));
      }
    } else {
      res.writeHead(404);
      res.end();
    }
  });

  server.listen(PORT, () => {
    log.info(`🚀 Health check server listening on port ${PORT}`);
  });

  return server;
}
