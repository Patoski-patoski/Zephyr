// zephyr-backend/src/services/WebSocketService.ts

import { WebSocketServer, WebSocket } from "ws";
import { Server as HttpServer } from "http";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "WebSocketService" });

class WebSocketService {
  private wss: WebSocketServer | null = null;

  /**
   * Initialize the WebSocket server on top of the existing HTTP server.
   */
  initialize(server: HttpServer) {
    this.wss = new WebSocketServer({ server });

    this.wss.on("connection", (ws: WebSocket) => {
      log.info("Client connected via WebSocket");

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

    log.info("WebSocket server initialized");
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
