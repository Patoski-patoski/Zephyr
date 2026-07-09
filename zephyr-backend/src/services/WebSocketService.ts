// zephyr-backend/src/services/WebSocketService.ts

import WebSocket from "ws";
import type { Server as HttpServer } from "http";
import { logger } from "@zephyr/core";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const WebSocketServer = require("ws").Server;

const log = logger.child({ module: "WebSocketService" });

class WebSocketService {
  private wss: InstanceType<typeof WebSocketServer> | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;

  initialize(_server: HttpServer) {
    this.wss = new WebSocketServer({ noServer: true });

    this.wss.on("connection", (ws: WebSocket, request: any) => {
      log.info("Client connected via WebSocket");

      // Initialize status
      (ws as any).isAlive = true;

      // Extract userId if provided in query
      const url = new URL(request.url || "", `http://${request.headers.host}`);
      const userId = url.searchParams.get("userId");
      if (userId) {
        (ws as any).userId = userId;
        log.info(`WebSocket client identified via query: ${userId}`);
      }

      ws.on("pong", () => {
        (ws as any).isAlive = true;
      });

      ws.on("message", (message: string) => {
        try {
          const parsed = JSON.parse(message.toString());
          if (parsed.type === "IDENTIFY" && parsed.userId) {
            (ws as any).userId = parsed.userId;
            log.info(`WebSocket client identified via message: ${parsed.userId}`);
          }
          log.debug("Received message from client", { message: message.toString() });
        } catch (err: any) {
          log.warn("Error parsing WebSocket message", { error: err.message });
        }
      });

      ws.on("close", (code, reason) => {
        log.info("Client disconnected from WebSocket", { code, reason: reason.toString() });
      });

      ws.on("error", (error) => {
        log.error("WebSocket client error", { error: error.message });
      });
    });

    // Clear any existing interval before starting a new one
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }

    this.heartbeatInterval = setInterval(() => {
      if (!this.wss) return;

      this.wss.clients.forEach((ws: any) => {
        if (ws.isAlive === false) {
          log.info("Terminating inactive WebSocket client");
          return ws.terminate();
        }
        ws.isAlive = false;
        // Ping is safe to call even if the client is already closing
        try {
          ws.ping();
        } catch {
          ws.terminate();
        }
      });
    }, 30000);

    log.info("WebSocket server initialized");
  }

  handleUpgrade(req: any, socket: any, head: Buffer, callback?: (ws: WebSocket) => void) {
    if (!this.wss) return socket.destroy();
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      if (callback) {
        callback(ws);
      } else {
        // Default: emit connection event on the WSS
        this.wss!.emit("connection", ws, req);
      }
    });
  }

  shutdown() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    if (this.wss) {
      log.info("Closing WebSocket server...");
      this.wss.clients.forEach((client) => {
        client.terminate();
      });
      this.wss.close();
      this.wss = null;
    }
  }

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

  sendToUser(userId: string, event: string, data: any) {
    if (!this.wss) return;

    const payload = JSON.stringify({ event, data });
    let count = 0;

    this.wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN && (client as any).userId === userId) {
        client.send(payload);
        count++;
      }
    });

    if (count > 0) {
      log.debug("Sent targeted message to user", { userId, event, clientCount: count });
    }
  }

  getClientCount(): number {
    if (!this.wss) return 0;
    let count = 0;
    this.wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) count++;
    });
    return count;
  }
}

export const webSocketService = new WebSocketService();
