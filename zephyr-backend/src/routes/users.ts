import express from "express";
import { authenticate, requireOwnership } from "../middleware/auth";
import { profileUpdateLimiter } from "../middleware/rateLimiter";
import { prisma } from "@zephyr/db";
import { NotFoundError } from "@zephyr/core";
import { handleZodError } from "../utils/errors/zodError";

import { userAddressSchema, updateUserBodySchema } from "./schema";

const router = express.Router();

/**
 * GET /api/users/:address
 * Get user profile by wallet address.
 * PUBLIC - no auth required
 */
router.get("/:address", async (req, res, next) => {
  try {
    const address = userAddressSchema.parse(req.params).address;

    const user = await prisma.user.findUnique({
      where: { walletAddress: address },
      select: {
        id: true,
        walletAddress: true,
        displayName: true,
        bio: true,
        avatar: true,
        twitter: true,
        discord: true,
        telegram: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new NotFoundError("User not found");
    }

    res.json({
      success: true,
      user,
    });
  } catch (error) {
    handleZodError(error, next);
    next(error);
  }
});

/**
 * PUT /api/users/:address
 * Update user profile
 * PROTECTED - Requires authentication and ownership
 */
router.put(
  "/:address",
  authenticate,
  requireOwnership("address"),
  profileUpdateLimiter,
  async (req, res, next) => {
    try {
      const rawAddress = req.params.address;
      const address = Array.isArray(rawAddress) ? rawAddress[0] : rawAddress;

      const validatedBody = updateUserBodySchema.parse(req.body);

      // update user
      const updatedUser = await prisma.user.update({
        where: { walletAddress: address },
        data: validatedBody,
        select: {
          id: true,
          walletAddress: true,
          displayName: true,
          bio: true,
          avatar: true,
          twitter: true,
          discord: true,
          telegram: true,
          updatedAt: true,
        },
      });
      return res.json({
        success: true,
        user: updatedUser,
      });
    } catch (error) {
      handleZodError(error, next);
      next(error);
    }
  },
);

/**
 * GET /api/users/:address/vaults
 * Get vaults created by user (as copier or master)
 * PUBLIC - no auth required
 */
router.get("/:address/vaults", async (req, res, next) => {
  try {
    const { address } = userAddressSchema.parse(req.params);

    const user = await prisma.user.findUnique({
      where: { walletAddress: address },
      include: {
        copierVaults: {
          // Relation for when this user is a copier
          include: {
            masterExecutionVault: {
              // Include the master vault details
              select: {
                masterWallet: true,
                vaultPda: true,
                user: {
                  // Include master user details
                  select: {
                    walletAddress: true,
                    displayName: true,
                    avatar: true,
                  },
                },
              },
            },
          },
        },
        masterExecutionVault: {
          // Relation for when this user is a master
          include: {
            copierVaults: {
              // Include copier vaults under this master
              select: {
                vaultPda: true,
                copierWallet: true,
                // ... other fields you might want to show for copiers
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundError("User not found");
    }

    res.json({
      success: true,
      copierVaults: user.copierVaults,
      masterExecutionVault: user.masterExecutionVault,
    });
  } catch (error) {
    handleZodError(error, next);
    next(error);
  }
});

export default router;
