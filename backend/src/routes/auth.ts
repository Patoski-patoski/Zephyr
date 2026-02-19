// backend/src/routes/auth.ts

import express from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";

import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from "../utils/jwt";
import { verifySignature, generateAuthMessage, extractNonceFromMessage } from "../utils/auth";
import { authenticate } from "../middleware/auth";
import { BadRequestError, UnauthorizedError } from "../utils/errors/ApiError";
import { handleZodError } from "../utils/errors/zodError";
import { nonceRequestSchema, verifyRequestSchema } from "./schema";
import { authLimiter } from "../middleware/rateLimiter";
import { prisma } from "../database/client";
import logger from "../config/logger";

const log = logger.child({ module: "auth Router" });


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

    // Store nonce temporarily in the database with a 5-minute expiration
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes from now

    await prisma.nonce.create({
      data: {
        walletAddress,
        nonce,
        expiresAt,
      },
    });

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
router.post("/verify", authLimiter, async (req, res, next) => {
  try {
    const { walletAddress, signature, message } = verifyRequestSchema.parse(
      req.body,
    );

    // Extract the nonce from the message
    const clientNonce = extractNonceFromMessage(message);
    if (!clientNonce) {
      throw new BadRequestError("Nonce not found in message");
    }

    // Retrieve the stored nonce from the database
    const storedNonce = await prisma.nonce.findUnique({
      where: { nonce: clientNonce, walletAddress: walletAddress },
    });

    if (!storedNonce) {
      throw new UnauthorizedError("Invalid or expired nonce");
    }

    // Check if the nonce has expired
    if (storedNonce.expiresAt < new Date()) {
      await prisma.nonce.delete({ where: { id: storedNonce.id } }); // Clean up expired nonce
      throw new UnauthorizedError("Nonce has expired");
    }

    // Validate inputs
    const isValid = verifySignature(walletAddress, signature, message);

    // Delete the nonce from the database to prevent replay attacks
    await prisma.nonce.delete({ where: { id: storedNonce.id } });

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

    // Generate Access and Refresh Tokens
    const accessToken = generateAccessToken({
      walletAddress: user.walletAddress,
      userId: user.id,
    });
    const refreshToken = generateRefreshToken({
      userId: user.id,
    });
    
    // Store hashed refresh token in the database
    const salt = await bcrypt.genSalt();
    const hashedRefreshToken = await bcrypt.hash(refreshToken, salt);

    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken: hashedRefreshToken },
    });
    
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      path: '/',
      sameSite: 'lax',       // ✅ Explicit SameSite
      maxAge: 14 * 24 * 60 * 60 * 1000, // 14 days in ms
      // secure: true,        // Uncomment when on HTTPS/production
    });

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      path: '/',
      sameSite: 'none',  // ✅ Changed from 'lax' — required for cross-site
      secure: true,      // ✅ Required whenever sameSite=none; ngrok is HTTPS so this works
      maxAge: 14 * 24 * 60 * 60 * 1000,
  });

    log.info("Verify: Cookie set");

    res.json({
      success: true,
      accessToken,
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
  }
});

/**
 * GET /api/auth/me
 * Get current authenticated user info.
 */
router.get("/me", authenticate, authLimiter, async (req, res) => {
  // this route should be protected by auth middleware
  res.json({
      success: true,
      user: req.user,
    });
});

/**
 * POST /api/auth/refresh
 * Refresh JWT token using a refresh token from cookies.
 */
router.post("/refresh", authLimiter, async (req, res, next) => {
    try {

        console.log("Cookies received:", req.headers.cookie);
        console.log("Parsed cookies:", req.cookies);
      
        const { refreshToken } = req.cookies;
        if (!refreshToken) {
            throw new UnauthorizedError("No refresh token provided");
        }

        const payload = verifyRefreshToken(refreshToken);
        if (!payload) {
            throw new UnauthorizedError("Invalid or expired refresh token");
        }

        const user = await prisma.user.findUnique({
            where: { id: payload.userId },
        });

        if (!user || !user.refreshToken) {
            // This could happen if the user logs out, invalidating the token
            throw new UnauthorizedError("No refresh token found for this user");
        }

        const isValidRefreshToken = await bcrypt.compare(refreshToken, user.refreshToken);
        if (!isValidRefreshToken) {
            throw new UnauthorizedError("Invalid refresh token");
        }

        // --- Refresh Token Rotation ---
        // Generate new tokens
        const newAccessToken = generateAccessToken({
            walletAddress: user.walletAddress,
            userId: user.id,
        });

        const newRefreshToken = generateRefreshToken({
            userId: user.id,
        });

        // Store hashed new refresh token
        const salt = await bcrypt.genSalt();
        const hashedNewRefreshToken = await bcrypt.hash(newRefreshToken, salt);

        await prisma.user.update({
            where: { id: user.id },
            data: { refreshToken: hashedNewRefreshToken },
        });

        // Send new refresh token in cookie
        res.cookie('refreshToken', newRefreshToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            path: "/",
            sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
            maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
        });

        res.json({
            success: true,
            accessToken: newAccessToken,
        });

    } catch (error) {
        // Clear the cookie on any refresh error to prevent reuse of invalid tokens
        res.clearCookie('refreshToken');
        next(error);
    }
});

router.post("/logout", async (req, res, next) => {
    try {
        const { refreshToken } = req.cookies;
        if (refreshToken) {
            // We don't strictly need to verify the token to logout,
            // but finding the user to nullify their token is good practice.
            const payload = verifyRefreshToken(refreshToken);
            if (payload) {
                await prisma.user.updateMany({
                    where: {
                        id: payload.userId,
                        refreshToken: { not: null },
                    },
                    data: { refreshToken: null },
                });
            }
        }
        
        // Clear the cookie on the client regardless
        res.clearCookie('refreshToken');
        res.status(200).json({ success: true, message: "Logged out successfully" });
    } catch (error) {
        // Even if there's an error, try to clear the cookie and respond
        res.clearCookie('refreshToken');
        res.status(200).json({ success: true, message: "Logged out" });
    }
});

export default router;