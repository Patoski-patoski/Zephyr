import express from "express";
import multer from "multer";
import { authenticate, requireOwnership } from "../middleware/auth";
import { profileUpdateLimiter } from "../middleware/rateLimiter";
import { prisma } from "@zephyr/db";
import { NotFoundError } from "@zephyr/core";
import { handleZodError } from "../utils/errors/zodError";
import sanitizeHtml from "sanitize-html";
import { storageService } from "../services/StorageService";

import { userAddressSchema, updateUserBodySchema, usernameSchema } from "./schema";

const router = express.Router();

// Multer configuration for memory storage
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024, // 2MB limit
  },
  fileFilter: (_req, file, cb) => {
    if (["image/png", "image/jpeg", "image/gif"].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Invalid file type. Only PNG, JPEG, and GIF are allowed."));
    }
  },
});

/**
 * Helper to sanitize plain text fields (stripping all HTML)
 */
const sanitizeInput = (text: string | undefined | null) => {
  if (!text) return text;
  return sanitizeHtml(text.trim(), {
    allowedTags: [],
    allowedAttributes: {},
  });
};

/**
 * POST /api/users/:address/avatar
 * Upload user profile avatar to Cloudflare R2
 * PROTECTED - Requires authentication and ownership
 */
router.post(
  "/:address/avatar",
  authenticate,
  requireOwnership("address"),
  upload.single("avatar"),
  async (req, res, next) => {
    try {
      const address = req.params.address;
      const file = req.file;

      if (!file) {
        return res.status(400).json({
          success: false,
          error: "No file uploaded",
        });
      }

      // Upload to R2
      const avatarUrl = await storageService.uploadAvatar(
        {
          buffer: file.buffer,
          mimetype: file.mimetype,
          originalname: file.originalname,
        },
        address,
      );

      // Update user in DB
      const updatedUser = await prisma.user.update({
        where: { walletAddress: address },
        data: { avatar: avatarUrl },
        select: {
          id: true,
          walletAddress: true,
          avatar: true,
        },
      });

      res.json({
        success: true,
        user: updatedUser,
      });
    } catch (error: any) {
      if (error.message === "Invalid file type. Only PNG, JPEG, and GIF are allowed.") {
        return res.status(400).json({ success: false, error: error.message });
      }
      next(error);
    }
  },
);

/**
 * GET /api/users/check-username/:username
 * Check if a username is available.
 * PUBLIC - no auth required
 */
router.get("/check-username/:username", async (req, res, next) => {
  try {
    const { username } = usernameSchema.parse(req.params);

    const existing = await prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      select: { id: true },
    });

    res.json({
      success: true,
      available: !existing,
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/users/by-username/:username
 * Get user profile by username.
 * PUBLIC - no auth required
 */
router.get("/by-username/:username", async (req, res, next) => {
  try {
    const { username } = usernameSchema.parse(req.params);

    const user = await prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      select: {
        id: true,
        walletAddress: true,
        username: true,
        displayName: true,
        bio: true,
        avatar: true,
        twitter: true,
        discord: true,
        telegram: true,
        lastSocialsUpdate: true,
        isVerified: true,
        createdAt: true,
        updatedAt: true,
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
    if (handleZodError(error, next)) return;
    next(error);
  }
});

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
        username: true,
        displayName: true,
        bio: true,
        avatar: true,
        twitter: true,
        discord: true,
        telegram: true,
        lastSocialsUpdate: true,
        isVerified: true,
        createdAt: true,
        updatedAt: true,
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
    if (handleZodError(error, next)) return;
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

      // Sanitize inputs
      if (validatedBody.displayName !== undefined)
        validatedBody.displayName = sanitizeInput(validatedBody.displayName) || null;
      if (validatedBody.bio !== undefined)
        validatedBody.bio = sanitizeInput(validatedBody.bio) || null;
      if (validatedBody.twitter !== undefined)
        validatedBody.twitter = sanitizeInput(validatedBody.twitter) || null;
      if (validatedBody.discord !== undefined)
        validatedBody.discord = sanitizeInput(validatedBody.discord) || null;
      if (validatedBody.telegram !== undefined)
        validatedBody.telegram = sanitizeInput(validatedBody.telegram) || null;
      if (validatedBody.username !== undefined)
        validatedBody.username = sanitizeInput(validatedBody.username) || undefined;

      // Fetch user to check cooldown and current username
      const existingUser = await prisma.user.findUnique({
        where: { walletAddress: address },
        select: {
          twitter: true,
          discord: true,
          telegram: true,
          lastSocialsUpdate: true,
          username: true,
        },
      });
      if (!existingUser) throw new NotFoundError("User not found");

      // Check username uniqueness if being changed
      if (validatedBody.username !== undefined) {
        const newUsername = validatedBody.username.toLowerCase();
        const currentUsername = existingUser.username?.toLowerCase();
        if (newUsername !== currentUsername) {
          const duplicate = await prisma.user.findUnique({
            where: { username: newUsername },
            select: { id: true },
          });
          if (duplicate) {
            return res.status(409).json({
              success: false,
              error: "Username is already taken",
            });
          }
        }
      }

      // Check if any restricted profile fields have changed (username, social links)
      const restrictedFieldsChanged =
        (validatedBody.username !== undefined &&
          validatedBody.username !== existingUser.username) ||
        (validatedBody.twitter !== undefined && validatedBody.twitter !== existingUser.twitter) ||
        (validatedBody.discord !== undefined && validatedBody.discord !== existingUser.discord) ||
        (validatedBody.telegram !== undefined && validatedBody.telegram !== existingUser.telegram);

      if (restrictedFieldsChanged && existingUser.lastSocialsUpdate) {
        const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
        const now = new Date();
        const lastUpdated = new Date(existingUser.lastSocialsUpdate);
        if (now.getTime() - lastUpdated.getTime() < SEVEN_DAYS_MS) {
          return res.status(429).json({
            success: false,
            error: "Username and social links can only be updated once every 7 days.",
          });
        }
      }

      // If restricted fields changed, update the timestamp
      const dataToUpdate: any = { ...validatedBody };

      // Always store username in lowercase for consistency
      if (dataToUpdate.username !== undefined) {
        dataToUpdate.username = dataToUpdate.username.toLowerCase();
      }

      if (restrictedFieldsChanged) {
        dataToUpdate.lastSocialsUpdate = new Date();
      }

      // update user
      const updatedUser = await prisma.user.update({
        where: { walletAddress: address },
        data: dataToUpdate,
        select: {
          id: true,
          walletAddress: true,
          username: true,
          displayName: true,
          bio: true,
          avatar: true,
          twitter: true,
          discord: true,
          telegram: true,
          lastSocialsUpdate: true,
          updatedAt: true,
        },
      });
      return res.json({
        success: true,
        user: updatedUser,
      });
    } catch (error) {
      if (handleZodError(error, next)) return;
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
    if (handleZodError(error, next)) return;
    next(error);
  }
});

export default router;
