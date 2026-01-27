// backend/src/index.ts

import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import morgan from "morgan";

import swaggerUi from "swagger-ui-express";
import yaml from "js-yaml";
import fs from "fs";
import path from "path";

import { prisma } from "./database/client";
import AuthRoutes from "./routes/auth";
import UserRoutes from "./routes/users";
import VaultRoutes from "./routes/vaults";

import { indexer } from "./services/IndexerService";
import { 
  ApiError,
  InternalServerError,
  NotFoundError 
} from "./utils/errors/ApiError"; // Import custom error classes

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(morgan("dev"));
app.use(express.static(path.join(__dirname, ".../../app")));

// database & health check
app.get("/health", async (req, res, next) => { // Add 'next' for error propagation
  try {
    // test db connection
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: "ok",
      database: "connected",
      timeStamp: new Date().toISOString(),
    });
  } catch (error) {
    next(new InternalServerError('Database connection failed')); // Propagate to error middleware
  }
});

// Load and serve OpenAPI specification from YAML file
try {
  const openApiPath = path.resolve(process.cwd(), "openapi.yaml");
  const openApiSpec = yaml.load(fs.readFileSync(openApiPath, "utf8"));
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiSpec as any));
} catch (e) {
  console.error("Failed to load or parse openapi.yaml for API docs:", e);
}

// API routes
app.get("/api/v1", (req, res) => {
  res.json({
    message: "Zephyr API v1",
    version: "1.0.0",
    endpoints: {
      auth: "/api/auth",
      users: "/api/users",
      vaults: "/api/vaults",
      docs: "/api-docs",
      idl: "/idl/zephyr.json", // Document the new IDL endpoint
    },
  });
});

// Serve Solana IDL
app.get("/idl/zephyr.json", (req, res) => {
  const idlPath = path.resolve(__dirname, "./idl/solana_program.json");
  res.sendFile(idlPath, (err) => {
    if (err) {
      console.error("Error serving IDL file:", err);
      res.status(404).json({ error: "IDL file not found" });
    }
  });
});

// Routes
app.use("/api/auth", AuthRoutes);
app.use("/api/users", UserRoutes);
app.use("/api/vaults", VaultRoutes);

// 404 handler
app.use((req, res, next) => { // Add 'next' here
  next(new NotFoundError(`Route ${req.method} ${req.originalUrl} does not exist`));
});

// Error handling middleware
app.use(
  (
    err: Error,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    // Log the error for debugging
    console.error(err);

    if (err instanceof ApiError) {
      return res.status(err.statusCode).json({
        status: err.status,
        message: err.message,
      });
    }

    // For any other unexpected errors, send a generic 500
    return res.status(500).json({
      status: 'error',
      message: 'Something went wrong!', // Generic message for unhandled errors
    });
  },
);

// Start server
app.listen(PORT, async () => {
  console.log(`🚀 Zephyr backend running on port ${PORT}`);
  console.log(`📡 Health: http://localhost:${PORT}/health`);
  console.log(`🔐 Auth: http://localhost:${PORT}/api/auth`);
  console.log(`👤 Users: http://localhost:${PORT}/api/users`);
  console.log(`🏦 Vaults: http://localhost:${PORT}/api/vaults`);
  console.log(`🎨 UI: http://localhost:${PORT}/vault-test.html`);

  // Start blockchain indexer
  console.log("\n Starting blockchain indexer...");
  await indexer.start();
  // Sync all existing vaults on startup
  console.log("\n🔄 Syncing existing vaults...");
  await indexer.syncAllVaults();

  console.log("\n✅ Server fully initialized\n");
});

// Graceful shutdown
process.on("SIGINT", () => {
  console.log("\n🛑 Shutting down gracefully...");
  indexer.stop();
  process.exit(0);
});
