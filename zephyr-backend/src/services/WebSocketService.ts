// zephyr-backend/src/services/WebSocketService.ts

import WebSocket, { WebSocketServer } from "ws";
import { Server as HttpServer } from "http";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "WebSocketService" });

class WebSocketService {
  private wss: WebSocketServer | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;

  /**
   * Initialize the WebSocket server on top of the existing HTTP server.
   */
  initialize(server: HttpServer) {
    this.wss = new WebSocketServer({ server });

    this.wss.on("connection", (ws: WebSocket) => {
      log.info("Client connected via WebSocket");

      // Mark client as alive for heartbeat
      (ws as any).isAlive = true;

      ws.on("pong", () => {
        (ws as any).isAlive = true;
      });

      ws.on("message", (message: string) => {
        log.debug("Received message from client", { message: message.toString() });
        // Handle client messages (e.g., subscription requests) if needed
      });

      ws.on("close", () => {
        log.info("Client disconnected from WebSocket");
      });

      ws.on("error", (error) => {
        log.error("WebSocket client error", { error: error.message });
      });
    });

    // Start heartbeat to keep connections alive
    this.heartbeatInterval = setInterval(() => {
      if (!this.wss) return;

      this.wss.clients.forEach((ws: any) => {
        if (ws.isAlive === false) {
          log.debug("Terminating inactive client");
          return ws.terminate();
        }
        ws.isAlive = false;
        ws.ping();
      });
    }, 30000); // Ping every 30 seconds

    log.info("WebSocket server initialized");
  }

  /**
   * Cleanup resources when shutting down.
   */
  shutdown() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    if (this.wss) {
      this.wss.close();
    }
  }

  /**
   * Broadcast a message to all connected clients.
   */
  broadcast(event: string, data: any) {
    if (!this.wss) {
      log.warn("WebSocketServer not initialized, cannot broadcast");
      return;
    }

    const payload = JSON.stringify({ event, data });
    let count = 0;

    this.wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
        count++;
      }
    });

    log.debug("Broadcasted message", { event, clientCount: count });
  }
}

export const webSocketService = new WebSocketService();
