"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
const adapter_pg_1 = require("@prisma/adapter-pg");
const client_1 = require("./generated/prisma/client"); // ← path changed
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
    throw new Error("DATABASE_URL is not defined in environment variables");
}
const isLocal = connectionString.includes("localhost") ||
    connectionString.includes("127.0.0.1");
const poolConfig = {
    connectionString,
    ssl: isLocal ? false : { rejectUnauthorized: false },
};
const adapter = new adapter_pg_1.PrismaPg(poolConfig);
exports.prisma = new client_1.PrismaClient({ adapter });
