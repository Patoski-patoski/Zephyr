import { rateLimiterService, RATE_LIMITER_CONFIGS } from "../services/RedisRateLimiterService";
import { RateLimiterRedis, RateLimiterMemory } from "rate-limiter-flexible";
import { Request } from "express";

type RateLimiterInstance = RateLimiterRedis | RateLimiterMemory;

let globalLimiterInstance: RateLimiterInstance | undefined;
let authLimiterInstance: RateLimiterInstance | undefined;
let syncLimiterInstance: RateLimiterInstance | undefined;
let profileUpdateLimiterInstance: RateLimiterInstance | undefined;
let walletAddressLimiterInstance: RateLimiterInstance | undefined;
let searchLimiterInstance: RateLimiterInstance | undefined;

export const initializeRateLimiters = async () => {
  globalLimiterInstance = rateLimiterService.createLimiter("global", RATE_LIMITER_CONFIGS.GLOBAL);
  authLimiterInstance = rateLimiterService.createLimiter("auth", RATE_LIMITER_CONFIGS.AUTH);
  syncLimiterInstance = rateLimiterService.createLimiter("sync", RATE_LIMITER_CONFIGS.SYNC);
  profileUpdateLimiterInstance = rateLimiterService.createLimiter(
    "profile",
    RATE_LIMITER_CONFIGS.PROFILE,
  );
  walletAddressLimiterInstance = rateLimiterService.createLimiter(
    "wallet",
    RATE_LIMITER_CONFIGS.WALLET,
  );
  searchLimiterInstance = rateLimiterService.createLimiter("search", RATE_LIMITER_CONFIGS.SEARCH);
};

export const globalLimiter = rateLimiterService.middleware(globalLimiterInstance);

export const authLimiter = rateLimiterService.middleware(authLimiterInstance);

export const syncLimiter = rateLimiterService.middleware(syncLimiterInstance);

export const searchLimiter = rateLimiterService.middleware(searchLimiterInstance);

export const profileUpdateLimiter = rateLimiterService.middleware(
  profileUpdateLimiterInstance,
  (req: Request) => {
    if (!req.user?.walletAddress) {
      return `ip:${req.ip ?? "0.0.0.0"}`;
    }
    return `wallet:${req.user.walletAddress}`;
  },
);

export const walletAddressLimiter = rateLimiterService.middleware(
  walletAddressLimiterInstance,
  (req: Request) => {
    if (!req.user?.walletAddress) {
      throw new Error("walletAddressLimiter must be used after authenticate middleware");
    }
    return `wallet:${req.user.walletAddress}:${req.ip ?? "unknown"}`;
  },
);
