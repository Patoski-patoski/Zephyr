import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";
import dotenv from "dotenv";

dotenv.config();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not defined in environment variables");
}

const isLocal =
  connectionString.includes("localhost") ||
  connectionString.includes("127.0.0.1");

// Configure pool with connection timeout for serverless DBs (Neon)
const poolConfig = {
  connectionString,
  ssl: isLocal ? false : { rejectUnauthorized: false },
  // Add timeouts to prevent ETIMEDOUT on idle connections
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 20000,
};

const adapter = new PrismaPg(poolConfig);
export const prisma = new PrismaClient({
  adapter,
  log: [
    { level: "warn", emit: "event" },
    { level: "error", emit: "event" },
  ],
});