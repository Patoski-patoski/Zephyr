// backend/src/middleware

import { rateLimit, ipKeyGenerator } from "express-rate-limit";

// Global rate limiter (already have in index.ts)
export const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === "OPTIONS",
  message: {
    error: "RATE_LIMIT_EXCEEDED",
    message: "Too many requests. Please try again later.",
  },
});

// Auth endpoints (prevent brute force)
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10, // 10 auth attempts per 15 min
  skipSuccessfulRequests: true, // Don't count successful auths
  skip: (req) => req.method === "OPTIONS",
  message: {
    error: "AUTH_RATE_LIMIT_EXCEEDED",
    message: "Too many authentication attempts. Please try again later.",
  },
});

// Vault sync (prevent spamming blockchain queries)
export const syncLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 min window
  limit: 30, // 30 syncs per 5 min
  message: {
    error: "SYNC_RATE_LIMIT_EXCEEDED",
    message: "Too many sync requests. Please wait a moment.",
  },
});

// Profile updates (less critical)
export const profileUpdateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => {
    if (!req.user?.walletAddress) {
      return ipKeyGenerator(req.ip ?? "0.0.0.0");
    }
    return req.user.walletAddress;
  },
  message: {
    error: "PROFILE_UPDATE_LIMIT_EXCEEDED",
    message: "Too many profile updates. Please try again later.",
  },
});

export const walletAddressLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => {
    if (!req.user?.walletAddress) {
      throw new Error("walletAddressLimiter must be used after authenticate");
    }

    const ipKey = ipKeyGenerator(req.ip ?? "0.0.0.0");
    return `${req.user.walletAddress}:${ipKey}`;
  },
  message: {
    error: "WALLET_RATE_LIMIT_EXCEEDED",
    message: "Too many attempts. Please try again later.",
  },
});
