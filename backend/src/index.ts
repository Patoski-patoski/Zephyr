//backend/src/index.ts

import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import { Connection, Keypair } from "@solana/web3.js";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import yaml from "js-yaml";
import fs from "fs";
import path from "path";

import { prisma } from "./database/client";
import AuthRoutes from "./routes/auth";
import UserRoutes from "./routes/users";
import profitTakeRoutes from "./routes/profitTake";
import VaultRoutes from "./routes/vaults";
import RiskRoutes from "./routes/risk";
import TierRoutes from "./routes/tier";
import { indexer } from "./services/IndexerService";
import { initializeObserverPatternIndexer } from "./services/ObserverPatternIndexer";
import { profitTakeMonitorService } from "./services/ProfitTakenMonitorService";
import { riskService } from "./services/RiskService";
import { analyticsAggregationService } from "./services/AnnalyticsAggregationService";
import logger from "./config/logger";
import { requestLogger } from "./middleware/requestLogger";
import { globalLimiter } from "./middleware/rateLimiter";
import { ApiError, InternalServerError, NotFoundError } from "./utils/errors/ApiError";
import { Zephyr } from "./target/types/zephyr";
import IDL from "./target/idl/zephyr.json";

dotenv.config();

class Server {
  private app: express.Application;
  private port: number;
  private observerIndexer: any;

  constructor() {
    this.app = express();
    this.port = Number(process.env.PORT) || 3000;

    this.initializeMiddleware();
    this.initializeHealthCheck();
    this.initializeRoutes();
    this.initializeSwagger();
    this.initializeErrorHandling();
  }

  private initializeMiddleware() {
    this.app.set("trust proxy", 1);
    this.app.disable("x-powered-by");

    // Middleware
    this.app.use(globalLimiter);
    this.app.use(requestLogger);
    this.app.use(
      cors({
        origin: [
          "https://zephyr-frontend-phi.vercel.app",
          // "https://e621-102-90-98-17.ngrok-free.app", // ✅ Add ngrok backend? No — add your FRONTEND origin
          "http://127.0.0.1:5500",
          "http://127.0.0.1:5173",
          "http://127.0.0.1:3000",
        ],
        methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "ngrok-skip-browser-warning"],
        credentials: true,
      }),
    );
    this.app.use(express.json());
    this.app.use(cookieParser());

    // Morgan stream to pipe logs to winston
    const stream = {
      write: (message: string) => logger.http(message.trim()),
    };
    this.app.use(morgan("dev", { stream }));
    this.app.use(express.static(path.join(__dirname, "./public")));
  }

  private initializeHealthCheck() {
    this.app.get("/health", async (req, res, next) => {
      try {
        // Test DB connection
        await prisma.$queryRaw`SELECT 1`;
        res.json({
          status: "ok",
          database: "connected",
          timeStamp: new Date().toISOString(),
        });
      } catch (error) {
        logger.error("Health check failed:", error);
        next(new InternalServerError("Database connection failed")); // Propagate to error middleware
      }
    });
  }

  private initializeSwagger() {
    try {
      const openApiPath = path.resolve(process.cwd(), "openapi.yaml");
      const openApiSpec = yaml.load(fs.readFileSync(openApiPath, "utf8"));
      this.app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiSpec as any));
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
          docs: "/api-docs",
          idl: "/idl/zephyr.json",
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

    // Serve Solana IDL
    this.app.get("/idl/zephyr.json", (req, res) => {
      const idlPath = path.resolve(__dirname, "./target/idl/zephyr.json");
      res.sendFile(idlPath, (err) => {
        if (err) {
          logger.error("Error serving IDL file:", err);
          res.status(404).json({ error: "IDL file not found" });
        }
      });
    });

    this.app.get("/test-auth.html", (req, res) => {
      const pubPath = path.resolve(__dirname, "./public/test-auth.html");
      res.sendFile(pubPath, (err) => {
        if (err) {
          logger.error("Error serving IDL file:", err);
          res.status(404).json({ error: "IDL file not found" });
        }
      });
    });
    this.app.get("/vault-test.html", (req, res) => {
      const pubPath = path.resolve(__dirname, "./public/vault-test.html");
      res.sendFile(pubPath, (err) => {
        if (err) {
          logger.error("Error serving IDL file:", err);
          res.status(404).json({ error: "IDL file not found" });
        }
      });
    });

    // API routes
    this.app.use("/api/auth", AuthRoutes);
    this.app.use("/api/users", UserRoutes);
    this.app.use("/api/vaults", VaultRoutes);
    this.app.use("/api/risk", RiskRoutes);
    this.app.use("api/tier", TierRoutes);
    this.app.use("/api/profit-take", profitTakeRoutes);
  }

  private initializeErrorHandling() {
    const IGNORED_PATHS = ["/favicon.ico", "/robots.txt"];

    this.app.use((req, res, next) => {
      if (IGNORED_PATHS.includes(req.path)) {
        return res.sendStatus(204);
      }
      next();
    });

    // 404 handler
    this.app.use((req, res, next) => {
      next(new NotFoundError(`Route ${req.method} ${req.originalUrl} does not exist`));
    });

    // Error handling middleware
    this.app.use(
      (err: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
        if (err instanceof NotFoundError) {
          logger.warn({
            message: err.message,
            method: req.method,
            path: req.originalUrl,
            statusCode: 404,
          });

          return res.status(404).json({
            status: "fail",
            message: err.message,
          });
        }

        if (err instanceof ApiError) {
          if (err.statusCode < 500) {
            logger.warn({
              message: err.message,
              statusCode: err.statusCode,
            });
          } else {
            logger.error(err);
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

  // initialize AnchorProgram for Observer Pattern Indexer
  private initializeAnchorProgram(): Program<Zephyr> {
    const rpcUrl = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
    const _programID = process.env.PROGRAM_ID || "6MeH8JaSSJbrgEsWkpHFt2SnNSGfQ8sPUaugnagdqk8h";

    const connection = new Connection(rpcUrl, "confirmed");

    // Create dummy wallet for read-only operations
    const dummyKeyPair = Keypair.generate();
    const wallet = {
      publicKey: dummyKeyPair.publicKey,
      signAllTransactions: async (txs: any) => txs,
      signTransaction: async (tx: any) => tx,
    };

    const provider = new AnchorProvider(
      connection,
      wallet as Wallet,
      AnchorProvider.defaultOptions(),
    );

    return new Program<Zephyr>(IDL as any, provider);
  }

  public async start() {
    this.app.listen(this.port, async () => {
      logger.info(`🚀 Zephyr backend running on port ${this.port}`);
      logger.info(`📡 Health: http://localhost:${this.port}/health`);
      logger.info(`🔐 Auth: http://localhost:${this.port}/api/auth`);
      logger.info(`👤 Users: http://localhost:${this.port}/api/users`);
      logger.info(`🏦 Vaults: http://localhost:${this.port}/api/vaults`);
      logger.info(`🎨 UI: http://localhost:${this.port}/vault-test.html`);

      // Start existing blockchain indexer (vault syncing)
      logger.info("\n Starting blockchain indexer...");
      await indexer.start();

      logger.info("\n🔄 Syncing existing vaults...");

      try {
        await indexer.syncAllVaults();
      } catch (err) {
        logger.error("Indexer failed, continuing startup", err);
      }

      logger.info("\n🎯 Starting Observer Pattern Indexer for copy trading...");
      try {
        const program = this.initializeAnchorProgram();
        this.observerIndexer = initializeObserverPatternIndexer(program);
        await this.observerIndexer.start();
        profitTakeMonitorService.start();
        await riskService.startRiskEventListeners(program);
        logger.info("\n📈 Starting Analytics Aggregation Service...");
        analyticsAggregationService.start();

        const stats = await this.observerIndexer.getStats();
        logger.info("📊 Observer Pattern Indexer stats:", stats);
      } catch (error) {
        logger.error("Failed to initialize Observer Pattern Indexer:", error);
      }
      logger.info("\n✅ Server fully initialized\n");
    });

    // Graceful shutdown
    process.on("SIGINT", async () => {
      logger.info("\n🛑 Shutting down gracefully...");
      indexer.stop();
      if (this.observerIndexer) {
        await this.observerIndexer.stop();
        analyticsAggregationService.stop();
      }
      profitTakeMonitorService.stop();
      process.exit(0);
    });

    process.on("SIGTERM", () => {
      logger.info("\n🛑 Shutting down aggressively...");
      profitTakeMonitorService.stop();
      process.exit(0);
    });
  }
}

// Create and start the server
const server = new Server();
server.start();
