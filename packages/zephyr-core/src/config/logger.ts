import winston from "winston";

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
const level = (): string => {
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

winston.addColors(colors);

const sanitizeFormat = winston.format((info) => {
  // Remove sensitive fields
  if (info.password) delete info.password;
  if (info.privateKey) delete info.privateKey;
  if (info.apiKey) info.apiKey = "***REDACTED***";

  return info;
});
/**
 * Development formatter (human-readable + metadata)
 */
const devFormat = winston.format.printf((info) => {
  const { timestamp, level, message, ...meta } = info;

  const metaString = Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : "";

  return `${timestamp} [${level}]: ${message}${metaString}`;
});

const transports: winston.transport[] = [];

if (process.env.NODE_ENV === "test") {
  transports.push(new winston.transports.Console({ silent: true }));
} else {
  transports.push(new winston.transports.Console());
}

// Add file logging in production for local debugging
if (process.env.NODE_ENV === "production") {
  transports.push(
    new winston.transports.File({
      filename: "logs/error.log",
      level: "error",
    }),
    new winston.transports.File({
      filename: "logs/combined.log",
    }),
  );
}

/**
 * Select formatter by environment
 */
const format =
  process.env.NODE_ENV === "development"
    ? winston.format.combine(
        sanitizeFormat(),
        winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss.SSS" }),
        winston.format.colorize({ all: true }),
        devFormat,
      )
    : winston.format.combine(winston.format.timestamp(), winston.format.json());

/**
 * Create logger
 */
const logger = winston.createLogger({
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

export function createChildLogger(module: string) {
  return logger.child({ module });
}

export default logger;
