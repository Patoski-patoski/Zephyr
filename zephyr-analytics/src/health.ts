import http from "http";
import { logger } from "@zephyr/core";

export function startHealthCheckServer(port: number = 3002): http.Server {
  const server = http.createServer((req, res) => {
    if (req.url === "/health" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", service: "zephyr-analytics" }));
    } else {
      res.writeHead(404);
      res.end();
    }
  });

  server.listen(port, () => {
    logger.info(`📊 Analytics health check server running on port ${port}`);
  });

  return server;
}
