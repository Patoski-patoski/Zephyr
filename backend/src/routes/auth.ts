// backend/src/routes/auth.ts

import express from "express";
import { z } from "zod";

import { generateToken } from "../utils/jwt";
import { verifySignature, generateAuthMessage } from "../utils/auth";
import { authenticate } from "../middleware/auth";
import { BadRequestError, UnauthorizedError } from "../utils/errors/ApiError";
import { handleZodError } from "../utils/errors/zodError";
import { nonceRequestSchema, verifyRequestSchema } from "./schema";
import { authLimiter } from "../middleware/rateLimiter";
import { prisma } from "../database/client";
import { isValidPublicKey } from "../utils/auth";

const router = express.Router();

/**
 * POST /api/auth/nonce
 * Generate a nonce message for the client to sign.
 */
router.post("/nonce", authLimiter, async (req, res, next) => {
  try {
    const { walletAddress } = nonceRequestSchema.parse(req.body);

    // Generate auth message
    const { message, nonce } = generateAuthMessage();

    // store nonce temporarily(we could use Redis for production)
    // for now, we'll just return it and verify in the next step
    return res.json({
      message,
      nonce,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return next(
        new BadRequestError(error.issues.map((e) => e.message).join(", ")),
      );
    }
    next(error);
  }
});

/**
 * POST /api/auth/verify
 * Verify the signed message and issue a JWT.
 */
router.post("/verifyx", authLimiter, async (req, res, next) => {
  try {
    const { walletAddress, signature, message } = verifyRequestSchema.parse(
      req.body,
    );

    // Validate inputs
    const isValid = verifySignature(walletAddress, signature, message);

    if (!isValid) {
      throw new UnauthorizedError("Invalid signature");
    }

    // Check if user exists, if not create
    let user = await prisma.user.findUnique({
      where: { walletAddress },
    });

    if (!user) {
      user = await prisma.user.create({
        data: {
          walletAddress,
          displayName: `User_${walletAddress.slice(0, 5)}`,
        },
      });
    }

    // Generate JWT
    const token = generateToken({
      walletAddress: user.walletAddress,
      userId: user.id,
    });

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        walletAddress: user.walletAddress,
        displayName: user.displayName,
        bio: user.bio,
        avatar: user.avatar,
      },
    });
  } catch (error) {
    handleZodError(error, next);
    next(error);
  }
});

router.post('/verify', authLimiter, async (req, res) => {
  try {
    const { walletAddress, signature, message } = req.body;
    
    // Validate inputs
    if (!walletAddress || !signature || !message) {
      return res.status(400).json({
        error: 'Missing required fields: walletAddress, signature, message',
      });
    }
    
    if (!isValidPublicKey(walletAddress)) {
      return res.status(400).json({
        error: 'Invalid wallet address',
      });
    }
    
    // Verify signature
    const isValid = verifySignature(walletAddress, signature, message);
    
    if (!isValid) {
      return res.status(401).json({
        error: 'Invalid signature',
      });
    }
    
    // Check if user exists, create if not
    let user = await prisma.user.findUnique({
      where: { walletAddress },
    });
    
    if (!user) {
      user = await prisma.user.create({
        data: {
          walletAddress,
          displayName: `User_${walletAddress.slice(0, 4)}`,
        },
      });
    }
    
    // Generate JWT token
    const token = generateToken({
      walletAddress: user.walletAddress,
      userId: user.id,
    });
    
    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        walletAddress: user.walletAddress,
        displayName: user.displayName,
        bio: user.bio,
        avatar: user.avatar,
      },
    });
  } catch (error) {
    console.error('Verification error:', error);
    res.status(500).json({
      error: 'Authentication failed',
    });
  }
});

/**
 * GET /api/auth/me
 * Get current authenticated user info.
 */
router.get("/me", authenticate, authLimiter, async (req, res) => {
  // this route should be protected by auth middleware
  res
    .json({
      success: true,
      user: req.user,
    })
    .status(200);
});

/**
 * POST /api/auth/refresh
 * Refresh JWT token.
 * PROTECTED ROUTE - Requires authentication
 */
router.post("/refresh", authenticate, authLimiter, async (req, res, next) => {
  try {
    if (!req.user) {
      throw new UnauthorizedError("No user information found in request");
    }

    // Generate new JWT
    const token = generateToken({
      walletAddress: req.user.walletAddress,
      userId: req.user.id,
    });

    res
      .json({
        success: true,
        token,
      })
      .status(200);
  } catch (error) {
    console.error("Token refresh error", (error as Error).message);
    next(error);
  }
});

export default router;
