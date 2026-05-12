// backend/tests/middleware/auth.test.ts

import { Request, Response, NextFunction } from "express";
import { authenticate, optionalAuthenticate, requireOwnership } from "../../middleware/auth";
import { prisma } from "@zephyr/db";
import * as jwtUtils from "../../utils/jwt";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
        debug: jest.fn(),
      }),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    },
  };
});

jest.mock("@zephyr/db", () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
    },
  },
}));

jest.mock("../../utils/jwt", () => ({
  extractTokenFromHeader: jest.fn(),
  verifyAccessToken: jest.fn(),
}));

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeReq(overrides: Partial<Request> = {}): Request {
  return {
    headers: {},
    params: {},
    user: undefined,
    ...overrides,
  } as unknown as Request;
}

function makeRes(): Response {
  return {} as Response;
}

function makeNext(): jest.MockedFunction<NextFunction> {
  return jest.fn();
}

const MOCK_USER = {
  id: "user-123",
  walletAddress: "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9",
  displayName: "Test User",
  bio: "test bio",
  avatar: "https://example.com/avatar.png",
};

// ─── authenticate ─────────────────────────────────────────────────────────────

describe("authenticate middleware", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("calls next() and attaches req.user when token is valid", async () => {
    const req = makeReq({ headers: { authorization: "Bearer valid-token" } });
    const next = makeNext();

    (jwtUtils.extractTokenFromHeader as jest.Mock).mockReturnValue("valid-token");
    (jwtUtils.verifyAccessToken as jest.Mock).mockReturnValue({
      userId: MOCK_USER.id,
      walletAddress: MOCK_USER.walletAddress,
    });
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(MOCK_USER);

    await authenticate(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith(); // no error
    expect(req.user).toBeDefined();
    expect(req.user!.walletAddress).toBe(MOCK_USER.walletAddress);
    expect(req.user!.id).toBe(MOCK_USER.id);
    expect(req.user!.avatarUrl).toBe(MOCK_USER.avatar);
  });

  it("calls next(UnauthorizedError) when no token is present", async () => {
    const req = makeReq();
    const next = makeNext();

    (jwtUtils.extractTokenFromHeader as jest.Mock).mockReturnValue(null);

    await authenticate(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
    expect(req.user).toBeUndefined();
  });

  it("calls next(UnauthorizedError) when token is invalid/expired", async () => {
    const req = makeReq({ headers: { authorization: "Bearer bad-token" } });
    const next = makeNext();

    (jwtUtils.extractTokenFromHeader as jest.Mock).mockReturnValue("bad-token");
    (jwtUtils.verifyAccessToken as jest.Mock).mockReturnValue(null);

    await authenticate(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it("calls next(UnauthorizedError) when user is not found in the database", async () => {
    const req = makeReq({ headers: { authorization: "Bearer valid-token" } });
    const next = makeNext();

    (jwtUtils.extractTokenFromHeader as jest.Mock).mockReturnValue("valid-token");
    (jwtUtils.verifyAccessToken as jest.Mock).mockReturnValue({
      userId: "ghost-id",
      walletAddress: "ghostWallet",
    });
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);

    await authenticate(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it("calls next(error) when prisma throws", async () => {
    const req = makeReq({ headers: { authorization: "Bearer valid-token" } });
    const next = makeNext();

    (jwtUtils.extractTokenFromHeader as jest.Mock).mockReturnValue("valid-token");
    (jwtUtils.verifyAccessToken as jest.Mock).mockReturnValue({ userId: "u1", walletAddress: "w" });
    (prisma.user.findUnique as jest.Mock).mockRejectedValue(new Error("DB connection lost"));

    await authenticate(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });
});

// ─── optionalAuthenticate ─────────────────────────────────────────────────────

describe("optionalAuthenticate middleware", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("attaches req.user and calls next() when a valid token is provided", async () => {
    const req = makeReq({ headers: { authorization: "Bearer valid-token" } });
    const next = makeNext();

    (jwtUtils.extractTokenFromHeader as jest.Mock).mockReturnValue("valid-token");
    (jwtUtils.verifyAccessToken as jest.Mock).mockReturnValue({
      userId: MOCK_USER.id,
      walletAddress: MOCK_USER.walletAddress,
    });
    (prisma.user.findUnique as jest.Mock).mockResolvedValue(MOCK_USER);

    await optionalAuthenticate(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user).toBeDefined();
    expect(req.user!.walletAddress).toBe(MOCK_USER.walletAddress);
  });

  it("calls next() without error when no token is present (unauthenticated request is ok)", async () => {
    const req = makeReq();
    const next = makeNext();

    (jwtUtils.extractTokenFromHeader as jest.Mock).mockReturnValue(null);

    await optionalAuthenticate(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user).toBeUndefined();
  });

  it("calls next() without attaching user when the token is invalid", async () => {
    const req = makeReq({ headers: { authorization: "Bearer invalid" } });
    const next = makeNext();

    (jwtUtils.extractTokenFromHeader as jest.Mock).mockReturnValue("invalid");
    (jwtUtils.verifyAccessToken as jest.Mock).mockReturnValue(null);

    await optionalAuthenticate(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user).toBeUndefined();
  });

  it("calls next() without error even when prisma throws (graceful degradation)", async () => {
    const req = makeReq({ headers: { authorization: "Bearer valid" } });
    const next = makeNext();

    (jwtUtils.extractTokenFromHeader as jest.Mock).mockReturnValue("valid");
    (jwtUtils.verifyAccessToken as jest.Mock).mockReturnValue({ userId: "u1", walletAddress: "w" });
    (prisma.user.findUnique as jest.Mock).mockRejectedValue(new Error("DB offline"));

    await optionalAuthenticate(req, makeRes(), next);

    // Still continues — no error propagated
    expect(next).toHaveBeenCalledWith();
    expect(req.user).toBeUndefined();
  });
});

// ─── requireOwnership ─────────────────────────────────────────────────────────

describe("requireOwnership middleware", () => {
  const OWNER_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";
  const OTHER_WALLET = "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf";

  function makeOwnerReq(paramWallet: string, userWallet: string): Request {
    return makeReq({
      params: { address: paramWallet },
      user: { id: "u1", walletAddress: userWallet, displayName: null, bio: null, avatarUrl: null },
    });
  }

  it("calls next() when the authenticated user owns the resource", () => {
    const req = makeOwnerReq(OWNER_WALLET, OWNER_WALLET);
    const next = makeNext();

    requireOwnership("address")(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith();
  });

  it("calls next(ForbiddenError) when wallets do not match", () => {
    const req = makeOwnerReq(OWNER_WALLET, OTHER_WALLET);
    const next = makeNext();

    requireOwnership("address")(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
  });

  it("calls next(UnauthorizedError) when req.user is not set", () => {
    const req = makeReq({ params: { address: OWNER_WALLET } });
    const next = makeNext();

    requireOwnership("address")(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
  });

  it("uses the default 'address' param when no argument is given", () => {
    const req = makeOwnerReq(OWNER_WALLET, OWNER_WALLET);
    const next = makeNext();

    requireOwnership()(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith();
  });

  it("works with a custom param name", () => {
    const req = makeReq({
      params: { walletParam: OWNER_WALLET },
      user: {
        id: "u1",
        walletAddress: OWNER_WALLET,
        displayName: null,
        bio: null,
        avatarUrl: null,
      },
    });
    const next = makeNext();

    requireOwnership("walletParam")(req, makeRes(), next);

    expect(next).toHaveBeenCalledWith();
  });
});
