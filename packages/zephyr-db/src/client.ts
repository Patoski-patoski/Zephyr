import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client"; // ← path changed
import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not defined in environment variables");
}

const isLocal =
  connectionString.includes("localhost") ||
  connectionString.includes("127.0.0.1");

  const poolConfig = {
    connectionString,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  };
  
  const adapter = new PrismaPg(poolConfig);
  export const prisma = new PrismaClient({ adapter });