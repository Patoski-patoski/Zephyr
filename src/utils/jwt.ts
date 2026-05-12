import jwt from "jsonwebtoken";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "JwtService" });

// Use separate secrets for access and refresh tokens
const ACCESS_TOKEN_SECRET = process.env.JWT_SECRET;
const REFRESH_TOKEN_SECRET = process.env.JWT_REFRESH_SECRET;

if (!ACCESS_TOKEN_SECRET || !REFRESH_TOKEN_SECRET) {
  throw new Error("JWT secret keys are not defined in environment variables.");
}

// Shortened for security - reduced window if token is compromised
const ACCESS_TOKEN_EXPIRATION = "15m"; // 15 minutes (was 1h)
const REFRESH_TOKEN_EXPIRATION = "7d"; // 7 days (was 14d)

/**
 * Access Token Payload interface
 */
export interface AccessTokenPayload {
  walletAddress: string;
  userId: string;
  iat?: number;
  exp?: number;
}

/**
 * Refresh Token Payload interface
 */
export interface RefreshTokenPayload {
  userId: string;
  iat?: number;
  exp?: number;
}

/**
 * Generate an Access Token for an authenticated user.
 * @param payload - The payload to include in the token.
 * @returns Signed JWT string.
 */
export function generateAccessToken(payload: Omit<AccessTokenPayload, "iat" | "exp">): string {
  return jwt.sign(payload, ACCESS_TOKEN_SECRET, {
    expiresIn: ACCESS_TOKEN_EXPIRATION,
  });
}

/**
 * Generate a Refresh Token for an authenticated user.
 * @param payload - The payload to include in the token.
 * @returns Signed JWT string.
 */
export function generateRefreshToken(payload: Omit<RefreshTokenPayload, "iat" | "exp">): string {
  return jwt.sign(payload, REFRESH_TOKEN_SECRET, {
    expiresIn: REFRESH_TOKEN_EXPIRATION,
  });
}

/**
 * Verify and decode an Access Token.
 * @param token - The JWT string to verify.
 * @returns Decoded payload or null if invalid.
 */
export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    return jwt.verify(token, ACCESS_TOKEN_SECRET, { algorithms: ["HS256"] }) as AccessTokenPayload;
  } catch (error) {
    log.warn("Failed to verify access token", { error });
    return null;
  }
}

/**
 * Verify and decode a Refresh Token.
 * @param token - The JWT string to verify.
 * @returns Decoded payload or null if invalid.
 */
export function verifyRefreshToken(token: string): RefreshTokenPayload | null {
  try {
    return jwt.verify(token, REFRESH_TOKEN_SECRET, {
      algorithms: ["HS256"],
    }) as RefreshTokenPayload;
  } catch (error) {
    log.warn("Failed to verify refresh token", { error });
    return null;
  }
}

/**
 * Extract token from Authorization header.
 * Format: "Bearer {token}"
 * @param authHeader - The Authorization header value.
 * @returns Extracted token string or null.
 */
export function extractTokenFromHeader(authHeader?: string): string | null {
  if (!authHeader) return null;

  const parts = authHeader.split(" ");

  if (parts.length != 2 || parts[0] !== "Bearer") {
    return null;
  }

  return parts[1];
}
