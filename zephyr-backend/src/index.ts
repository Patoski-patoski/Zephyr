// zephyr-backend/src/index.ts

import dotenv from "dotenv";
dotenv.config();

import express from "express";
import cors from "cors";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import yaml from "js-yaml";
import fs from "fs";
import path from "path";

import { prisma } from "@zephyr/db";
import AuthRoutes from "./routes/auth";
import UserRoutes from "./routes/users";
import internalRoutes from "./routes/internal";
import profitTakeRoutes from "./routes/profitTake";
import VaultRoutes from "./routes/vaults";
import RiskRoutes from "./routes/risk";
import TierRoutes from "./routes/tier";
import leaderboardRoutes from "./routes/leaderboard";
import chartRoutes from "./routes/chart";
import socialRoutes from "./routes/social";
import MarketRoutes from "./routes/market";
import tradeRoutes from "./routes/trades";
import SearchRoutes from "./routes/search";
import AdminRoutes from "./routes/admin";
import RpcRoutes, { HELIUS_WS_URL } from "./routes/rpc";

import { logger } from "@zephyr/core";
import WebSocket from "ws";
import { webSocketService } from "./services/WebSocketService";
import { requestLogger } from "./middleware/requestLogger";
import { globalLimiter, initializeRateLimiters } from "./middleware/rateLimiter";
import { ApiError, InternalServerError, NotFoundError } from "@zephyr/core";
import { IDL } from "@zephyr/program";
import { connectRedis } from "./config/redis";
import { rateLimiterService } from "./services/RedisRateLimiterService";
import { marketDataService } from "./services/MarketDataService";
import { nonceCleanupService } from "./services/NonceCleanupService";
import { tradeCleanupService } from "./services/TradeCleanupService";
import { profitTakeMonitorService } from "./services/ProfitTakenMonitorService";

import { metricsMiddleware } from "./middleware/metricsMiddleware";
import { register } from "./middleware/metrics";

class Server {
  private app: express.Application;
  private port: number;

  constructor() {
    this.app = express();
    this.port = Number(process.env.PORT) || 3001;

    this.initializeMiddleware();
    this.initializeHealthCheck();
    this.initializeRoutes();
    this.initializeSwagger();
    this.initializeErrorHandling();
  }

  private initializeMiddleware() {
    this.app.set("trust proxy", 1);
    this.app.disable("x-powered-by");

    // 1. Log every request first for debugging
    this.app.use(requestLogger);

    // 1b. Prometheus metrics (before other middleware to capture all requests)
    this.app.use(metricsMiddleware);

    // 2. CORS first - so OPTIONS preflight always gets headers
    this.app.use(
      cors({
        origin: [
          "https://zephyr-frontend-phi.vercel.app",
          "https://zephyr-web-sable.vercel.app",
          "https://zephyr-web1.vercel.app",
          "https://zephyr-web1-l09rhd0d6-lightneeings-projects.vercel.app",
          "https://zephyr-web1-git-main-lightneeings-projects.vercel.app",
          "https://app.zephyrlabs.gg",
          "http://localhost:5173",
          "http://127.0.0.1:5173",
          "http://localhost:3000",
          "http://127.0.0.1:3000",
          "http://localhost:3002",
          "http://127.0.0.1:3002",
        ],
        methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allowedHeaders: [
          "Content-Type",
          "Authorization",
          "ngrok-skip-browser-warning",
          "solana-client",
          "x-device-id",
          "x-wallet-address",
        ],
        credentials: true,
      }),
    );

    this.app.use(express.json());
    this.app.use(cookieParser());

    // Apply global rate limiting to all requests (skip in development to save Redis quota).
    // ⚠️ Excluding /api/v1/rpc: the Solana RPC proxy is the workhorse behind the wallet's
    // Connection objects and fans out many reads. Lumping it into the same 100 req/min
    // budget as REST calls is what hammered users with RATE_LIMIT_EXCEEDED 429s. The RPC
    // route now has its own tuned limiter + read caching + upstream coalescing/concurrency
    // cap, so it protects Helius without starving the app.
    if (process.env.NODE_ENV !== "development") {
      this.app.use((req, res, next) => {
        if (req.path.startsWith("/api/v1/rpc")) return next();
        return globalLimiter(req, res, next);
      });
    }

    const stream = {
      write: (message: string) => logger.http(message.trim()),
    };
    this.app.use(morgan("dev", { stream }));
    this.app.use(express.static(path.join(__dirname, "./public")));
  }

  private initializeHealthCheck() {
    this.app.get("/health", async (req, res, next) => {
      try {
        await prisma.$queryRaw`SELECT 1`;
        res.json({
          status: "ok",
          database: "connected",
          timeStamp: new Date().toISOString(),
        });
      } catch (error) {
        logger.error("Health check failed:", error);
        next(new InternalServerError("Database connection failed"));
      }
    });

    this.app.get("/metrics", async (_req, res) => {
      try {
        res.set("Content-Type", register.contentType);
        res.end(await register.metrics());
      } catch {
        res.status(500).end();
      }
    });
  }

  private initializeSwagger() {
    try {
      const openApiPath = path.resolve(process.cwd(), "openapi.yaml");
      if (fs.existsSync(openApiPath)) {
        const openApiSpec = yaml.load(fs.readFileSync(openApiPath, "utf8"));
        this.app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiSpec as any));
      }
    } catch (e) {
      logger.error("Failed to load or parse openapi.yaml for API docs:", e);
    }
  }

  private initializeRoutes() {
    this.app.get("/api/v1", (req, res) => {
      res.json({
        message: "Zephyr API v1",
        version: "1.0.0",
        endpoints: {
          auth: "/api/auth",
          users: "/api/users",
          vaults: "/api/vaults",
          risk: "/api/risk",
          tier: "/api/tier",
          leaderboard: "/api/leaderboard",
          social: "/api/social",
          market: "/api/market",
          admin: "/api/admin",
        },
      });
    });

    this.app.get("/", (_req, res) => {
      res.status(200).json({
        service: "Zephyr Backend",
        status: "ok",
        uptime: process.uptime(),
      });
    });

    this.app.get("/idl/zephyr.json", (req, res) => {
      res.json(IDL);
    });

    // API v1 routes
    this.app.use("/api/v1/auth", AuthRoutes);
    this.app.use("/api/v1/users", UserRoutes);
    this.app.use("/internal", internalRoutes);
    this.app.use("/api/v1/vaults", VaultRoutes);
    this.app.use("/api/v1/trades", tradeRoutes);
    this.app.use("/api/v1/risk", RiskRoutes);
    this.app.use("/api/v1/leaderboard", leaderboardRoutes);
    this.app.use("/api/v1/tier", TierRoutes);
    this.app.use("/api/v1/profit-take", profitTakeRoutes);
    this.app.use("/api/v1/social", socialRoutes);
    this.app.use("/api/v1/search", SearchRoutes);
    this.app.use("/api/v1", chartRoutes);
    this.app.use("/api/v1/market", MarketRoutes);
    this.app.use("/api/v1/admin", AdminRoutes);
    this.app.use("/api/v1/rpc", RpcRoutes);
  }

  private initializeErrorHandling() {
    const IGNORED_PATHS = ["/favicon.ico", "/robots.txt"];

    this.app.use((req, res, next) => {
      if (IGNORED_PATHS.includes(req.path)) {
        return res.sendStatus(204);
      }
      next();
    });

    this.app.use((req, res, next) => {
      if (req.method === "OPTIONS") {
        return next();
      }
      next(new NotFoundError(`Route ${req.method} ${req.originalUrl} does not exist`));
    });

    this.app.use(
      (err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
        if (err instanceof ApiError) {
          if (err.statusCode >= 500) {
            logger.error(err);
          } else {
            logger.warn({
              message: err.message,
              method: req.method,
              path: req.originalUrl,
              statusCode: err.statusCode,
            });
          }

          return res.status(err.statusCode).json({
            status: err.status,
            message: err.message,
          });
        }

        logger.error(err);

        return res.status(500).json({
          status: "error",
          message: "Something went wrong",
        });
      },
    );
  }

  public async start() {
    try {
      // Connect to Redis and start background services
      await connectRedis();
      await rateLimiterService.connect();
      await initializeRateLimiters();

      marketDataService.startBackgroundRefresh();
      nonceCleanupService.start();
      tradeCleanupService.start();
      profitTakeMonitorService.start();
    } catch (err) {
      logger.error("Failed to initialize background services:", err);
    }

    const httpServer = this.app.listen(this.port, async () => {
      logger.info(`🚀 Zephyr backend running on port ${this.port}`);
      logger.info(`📡 Program ID: ${process.env.PROGRAM_ID}`);
      logger.info(`📡 Health: http://localhost:${this.port}/health`);
    });

    // Set a reasonable server timeout (e.g., 60 seconds)
    // to prevent hanging connections from blocking the event loop indefinitely.
    httpServer.setTimeout(60000);

    webSocketService.initialize(httpServer);

    // Route WebSocket upgrades: /api/v1/rpc → Helius proxy, everything else → app WS
    httpServer.on("upgrade", (req, socket, head) => {
      const url = new URL(req.url || "/", `http://${req.headers.host}`);

      if (url.pathname === "/api/v1/rpc" && HELIUS_WS_URL) {
        // Proxy Solana RPC WebSocket to Helius
        const heliusWs = new WebSocket(HELIUS_WS_URL);

        // ws.close(code) requires a valid RFC-6455 code (1000–4999).
        // Browser disconnects often send code=0 or undefined, which throws
        // "First argument must be a valid error code number" and crashes the
        // process. Normalise before forwarding.
        const safeCode = (code: number): number => {
          if (!Number.isInteger(code)) return 1000;
          const valid =
            code === 1000 ||
            (code >= 3000 && code <= 4999) ||
            [1001, 1002, 1003, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014].includes(code);
          return valid ? code : 1000;
        };

        heliusWs.on("open", () => {
          // Accept the client upgrade and pipe messages bidirectionally
          webSocketService.handleUpgrade(req, socket, head, (clientWs) => {
            heliusWs.on("message", (data) => {
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.send(data);
              }
            });
            heliusWs.on("close", (code, reason) => {
              if (
                clientWs.readyState === WebSocket.OPEN ||
                clientWs.readyState === WebSocket.CONNECTING
              ) {
                clientWs.close(safeCode(code), reason.toString());
              }
            });
            heliusWs.on("error", (err) => {
              logger.error("Helius WS proxy error:", err.message);
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close(1011, "Upstream error");
              }
            });

            clientWs.on("message", (data) => {
              if (heliusWs.readyState === WebSocket.OPEN) {
                heliusWs.send(data);
              }
            });
            clientWs.on("close", (code, reason) => {
              if (
                heliusWs.readyState === WebSocket.OPEN ||
                heliusWs.readyState === WebSocket.CONNECTING
              ) {
                heliusWs.close(safeCode(code), reason.toString());
              }
            });
          });
        });

        heliusWs.on("error", (err) => {
          logger.error("Helius WS connection error:", err.message);
          socket.destroy();
        });
      } else {
        // All other WebSocket connections go to the app's event system
        webSocketService.handleUpgrade(req, socket, head);
      }
    });

    // Global lifecycle and error management
    process.on("uncaughtException", (error) => {
      logger.error("❌ UNCAUGHT EXCEPTION! Shutting down...", error);
      process.exit(1);
    });

    process.on("unhandledRejection", (reason) => {
      logger.error("❌ UNHANDLED REJECTION! Shutting down...", reason);
      process.exit(1);
    });

    process.on("SIGTERM", () => {
      logger.info("\n🛑 SIGTERM received. Shutting down gracefully...");
      nonceCleanupService.stop();
      profitTakeMonitorService.stop();
      webSocketService.shutdown();
      httpServer.close(() => {
        logger.info("👋 Server closed.");
        process.exit(0);
      });
    });

    process.on("SIGINT", () => {
      logger.info("\n🛑 SIGINT (Ctrl+C) received. Shutting down gracefully...");
      nonceCleanupService.stop();
      profitTakeMonitorService.stop();
      webSocketService.shutdown();
      httpServer.close(() => {
        logger.info("👋 Server closed.");
        process.exit(0);
      });
    });
  }
}

const server = new Server();
server.start();
