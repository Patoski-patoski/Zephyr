// backend/src/index.ts

<<<<<<< HEAD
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
import VaultRoutes from './routes/vaults';
=======
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import morgan from 'morgan';

import swaggerUi from 'swagger-ui-express';
import yaml from 'js-yaml';
import fs from 'fs';
import path from 'path';

import { prisma } from './database/client';
import AuthRoutes from './routes/auth';
import UserRoutes from './routes/users';
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
<<<<<<< HEAD
app.use(morgan("dev"));


// Load and serve OpenAPI specification from YAML file
try {
  const openApiPath = path.resolve(process.cwd(), "openapi.yaml");
  const openApiSpec = yaml.load(fs.readFileSync(openApiPath, "utf8"));
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiSpec as any));
} catch (e) {
  console.error("Failed to load or parse openapi.yaml for API docs:", e);
}


// database & health check
app.get("/health", async (req, res) => {
  try {
    // test db connection
    await prisma.$queryRaw`SELECt 1`;
    res.json({
      status: "ok",
      database: "connected",
      timeStamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      database: "disconnected",
      error: (error as Error).message,
    });
  }
});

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
=======
app.use(morgan('dev'));

// API routes
app.get('/api/v1', (req, res) => {
  res.json({ 
    message: 'Zephyr API v1', 
    version: '1.0.0',
    endpoints: {
      auth: '/api/auth',
      users: '/api/users',
      docs: '/api-docs'
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c
    },
  });
});

<<<<<<< HEAD
// Routes
app.use("/api/auth", AuthRoutes);
app.use("/api/users", UserRoutes);
app.use("/api/vaults", VaultRoutes);


// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: "Endpoint not found",
    message: `Route ${req.method} ${req.originalUrl} does not exist`,
  });
});

// Error handling middleware
app.use(
  (
    err: any,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    console.error(err.stack);
    res.status(500).json({
      error: "Internal server error",
      message: err.message,
    });
  },
);
=======
// Load and serve OpenAPI specification from YAML file
try {
  const openApiPath = path.resolve(process.cwd(), 'openapi.yaml');
  const openApiSpec = yaml.load(fs.readFileSync(openApiPath, 'utf8'));
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec as any));
} catch (e) {
  console.error('Failed to load or parse openapi.yaml for API docs:', e);
}

// Routes
app.use('/api/auth', AuthRoutes);
app.use('/api/users', UserRoutes);

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        error: 'Endpoint not found',
        message: `Route ${req.method} ${req.originalUrl} does not exist`
    });
});
// database & health check
app.get('/health', async (req, res) => {
    try {
        // test db connection
        await prisma.$queryRaw`SELECt 1`;
        res.json({
            status: 'ok',
            database: 'connected',
            timeStamp: new Date().toISOString()
        });
    } catch (error) {
        res.status(500).json({
            status: 'error',
            database: 'disconnected',
            error: (error as Error).message
        });
    }
});



// Error handling
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err.stack);
  res.status(500).json({ 
    error: 'Internal server error',
    message: err.message
  });
});
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Zephyr backend running on port ${PORT}`);
  console.log(`📡 Health: http://localhost:${PORT}/health`);
  console.log(`🔐 Auth: http://localhost:${PORT}/api/auth`);
  console.log(`👤 Users: http://localhost:${PORT}/api/users`);
<<<<<<< HEAD
  console.log(`🏦 Vaults: http://localhost:${PORT}/api/vaults`);
});
=======
});
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c
