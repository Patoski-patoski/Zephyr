// backend/tests/utils/jwt.test.ts

// ─── Env setup (must be before imports) ──────────────────────────────────────

process.env.JWT_SECRET = "test-access-secret-that-is-long-enough";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret-that-is-long-enough";

import jwt from "jsonwebtoken";
import {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  extractTokenFromHeader,
  AccessTokenPayload,
  RefreshTokenPayload,
} from "../../utils/jwt";

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("generateAccessToken", () => {
  const payload = { walletAddress: "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9", userId: "u1" };

  it("returns a non-empty string", () => {
    const token = generateAccessToken(payload);
    expect(typeof token).toBe("string");
    expect(token.length).toBeGreaterThan(0);
  });

  it("encodes walletAddress and userId in the payload", () => {
    const token = generateAccessToken(payload);
    const decoded = jwt.decode(token) as AccessTokenPayload;
    expect(decoded.walletAddress).toBe(payload.walletAddress);
    expect(decoded.userId).toBe(payload.userId);
  });

  it("token expires (has exp claim)", () => {
    const token = generateAccessToken(payload);
    const decoded = jwt.decode(token) as AccessTokenPayload;
    expect(decoded.exp).toBeDefined();
    expect(decoded.exp!).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });

  it("produces different tokens for different userId values", () => {
    const t1 = generateAccessToken({ ...payload, userId: "u1" });
    const t2 = generateAccessToken({ ...payload, userId: "u2" });
    expect(t1).not.toBe(t2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("generateRefreshToken", () => {
  const payload: Omit<RefreshTokenPayload, "iat" | "exp"> = { userId: "user-42" };

  it("returns a non-empty string", () => {
    expect(generateRefreshToken(payload).length).toBeGreaterThan(0);
  });

  it("encodes userId in the payload", () => {
    const token = generateRefreshToken(payload);
    const decoded = jwt.decode(token) as RefreshTokenPayload;
    expect(decoded.userId).toBe("user-42");
  });

  it("has a longer expiry than an access token", () => {
    const access = generateAccessToken({ walletAddress: "addr", userId: "u1" });
    const refresh = generateRefreshToken(payload);

    const aDecoded = jwt.decode(access) as AccessTokenPayload;
    const rDecoded = jwt.decode(refresh) as RefreshTokenPayload;

    expect(rDecoded.exp!).toBeGreaterThan(aDecoded.exp!);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("verifyAccessToken", () => {
  const payload = { walletAddress: "wallet-1", userId: "user-1" };

  it("returns the decoded payload for a valid token", () => {
    const token = generateAccessToken(payload);
    const decoded = verifyAccessToken(token);

    expect(decoded).not.toBeNull();
    expect(decoded!.walletAddress).toBe(payload.walletAddress);
    expect(decoded!.userId).toBe(payload.userId);
  });

  it("returns null for a malformed token string", () => {
    expect(verifyAccessToken("not.a.jwt")).toBeNull();
  });

  it("returns null for an empty string", () => {
    expect(verifyAccessToken("")).toBeNull();
  });

  it("returns null for a token signed with the wrong secret", () => {
    const wrongToken = jwt.sign(payload, "wrong-secret", { expiresIn: "1h" });
    expect(verifyAccessToken(wrongToken)).toBeNull();
  });

  it("returns null for an expired token", () => {
    const expiredToken = jwt.sign(payload, process.env.JWT_SECRET!, { expiresIn: "0s" });
    // Give it a moment to actually expire
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        expect(verifyAccessToken(expiredToken)).toBeNull();
        resolve();
      }, 50);
    });
  });

  it("returns null for a refresh token passed to verifyAccessToken", () => {
    const refreshToken = generateRefreshToken({ userId: "u1" });
    // Refresh token is signed with a different secret → null
    expect(verifyAccessToken(refreshToken)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("verifyRefreshToken", () => {
  it("returns the decoded payload for a valid refresh token", () => {
    const token = generateRefreshToken({ userId: "user-99" });
    const decoded = verifyRefreshToken(token);

    expect(decoded).not.toBeNull();
    expect(decoded!.userId).toBe("user-99");
  });

  it("returns null for an invalid token", () => {
    expect(verifyRefreshToken("garbage")).toBeNull();
  });

  it("returns null for an access token passed to verifyRefreshToken", () => {
    const accessToken = generateAccessToken({ walletAddress: "w", userId: "u1" });
    expect(verifyRefreshToken(accessToken)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("extractTokenFromHeader", () => {
  it("returns the token from a valid Bearer header", () => {
    expect(extractTokenFromHeader("Bearer my-jwt-token")).toBe("my-jwt-token");
  });

  it("returns null when the Authorization header is undefined", () => {
    expect(extractTokenFromHeader(undefined)).toBeNull();
  });

  it("returns null when the header has no Bearer prefix", () => {
    expect(extractTokenFromHeader("my-jwt-token")).toBeNull();
  });

  it("returns null for 'Token my-jwt-token' (wrong scheme)", () => {
    expect(extractTokenFromHeader("Token my-jwt-token")).toBeNull();
  });

  it("returns null for a header with only 'Bearer' and no token", () => {
    expect(extractTokenFromHeader("Bearer")).toBeNull();
  });

  it("returns null for an empty string", () => {
    expect(extractTokenFromHeader("")).toBeNull();
  });

  it("returns null for 'Bearer  two-spaces' (extra space creates 3 parts)", () => {
    // Split produces ["Bearer", "", "token"] — length > 2 → null
    expect(extractTokenFromHeader("Bearer  extra")).toBeNull();
  });
});
