// zephyr-backend/src/tests/services/WebSocketService.test.ts

import { webSocketService } from "../../services/WebSocketService";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Server: WebSocketServer } = require("ws");
import type { Server as HttpServer } from "http";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("ws", () => {
  const mWebSocketServer = jest.fn().mockImplementation(() => ({
    on: jest.fn(),
    close: jest.fn(),
    clients: new Set(),
  }));
  const mWebSocket = { OPEN: 1, Server: mWebSocketServer };
  return mWebSocket;
});

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    },
  };
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("WebSocketService", () => {
  let mockHttpServer: HttpServer;

  beforeEach(() => {
    mockHttpServer = {} as HttpServer;
  });

  afterEach(() => {
    webSocketService.shutdown();
    jest.clearAllMocks();
  });

  describe("initialize", () => {
    it("creates a new WebSocketServer in noServer mode", () => {
      webSocketService.initialize(mockHttpServer);
      expect(WebSocketServer).toHaveBeenCalledWith({ noServer: true });
    });
  });

  describe("broadcast", () => {
    it("sends message to all open clients", () => {
      webSocketService.initialize(mockHttpServer);
      const mockWss = (WebSocketServer as unknown as jest.Mock).mock.results[0].value;

      const mockClient1 = { readyState: 1, send: jest.fn(), terminate: jest.fn(), ping: jest.fn() }; // 1 = OPEN
      const mockClient2 = { readyState: 0, send: jest.fn(), terminate: jest.fn(), ping: jest.fn() }; // 0 = CONNECTING

      mockWss.clients.add(mockClient1);
      mockWss.clients.add(mockClient2);

      webSocketService.broadcast("TEST_EVENT", { foo: "bar" });

      expect(mockClient1.send).toHaveBeenCalledWith(
        JSON.stringify({
          event: "TEST_EVENT",
          data: { foo: "bar" },
        }),
      );
      expect(mockClient2.send).not.toHaveBeenCalled();
    });
  });
});
