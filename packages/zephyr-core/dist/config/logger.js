"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createChildLogger = createChildLogger;
const winston_1 = __importDefault(require("winston"));
/**
 * Log levels (ordered by severity)
 */
const levels = {
    error: 0,
    warn: 1,
    info: 2,
    http: 3,
    debug: 4,
};
/**
 * Resolve log level based on environment
 */
const level = () => {
    const env = process.env.NODE_ENV ?? "development";
    return env === "development" ? "debug" : "info";
};
/**
 * Colors for development output
 */
const colors = {
    error: "red",
    warn: "yellow",
    info: "green",
    http: "magenta",
    debug: "white",
};
winston_1.default.addColors(colors);
const sanitizeFormat = winston_1.default.format((info) => {
    // Remove sensitive fields
    if (info.password)
        delete info.password;
    if (info.privateKey)
        delete info.privateKey;
    if (info.apiKey)
        info.apiKey = "***REDACTED***";
    return info;
});
/**
 * Development formatter (human-readable + metadata)
 */
const devFormat = winston_1.default.format.printf((info) => {
    const { timestamp, level, message, ...meta } = info;
    const metaString = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : "";
    return `${timestamp} [${level}]: ${message}${metaString}`;
});
const transports = [];
if (process.env.NODE_ENV === "test") {
    transports.push(new winston_1.default.transports.Console({ silent: true }));
}
else {
    transports.push(new winston_1.default.transports.Console());
}
// Add file logging in production for local debugging
if (process.env.NODE_ENV === "production") {
    transports.push(new winston_1.default.transports.File({
        filename: "logs/error.log",
        level: "error",
    }), new winston_1.default.transports.File({
        filename: "logs/combined.log",
    }));
}
/**
 * Select formatter by environment
 */
const format = process.env.NODE_ENV === "development"
    ? winston_1.default.format.combine(sanitizeFormat(), winston_1.default.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss.SSS" }), winston_1.default.format.colorize({ all: true }), devFormat)
    : winston_1.default.format.combine(winston_1.default.format.timestamp(), winston_1.default.format.json());
/**
 * Create logger
 */
const logger = winston_1.default.createLogger({
    level: level(),
    levels,
    format,
    /**
     * Default metadata injected into every log entry
     */
    defaultMeta: {
        service: process.env.SERVICE_NAME || "zephyr-service",
        env: process.env.NODE_ENV,
    },
    /**
     * Transports
     * - Console only (recommended for modern platforms)
     */
    transports,
    /**
     * Capture fatal errors
     */
    exceptionHandlers: transports,
    rejectionHandlers: transports,
});
function createChildLogger(module) {
    return logger.child({ module });
}
exports.default = logger;
