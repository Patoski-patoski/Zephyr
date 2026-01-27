import express from 'express';
import { z } from 'zod';
import { authenticate, requireOwnership } from '../middleware/auth';
import { prisma } from '../database/client';
import { isValidPublicKey } from '../utils/auth';
import { BadRequestError, NotFoundError } from '../utils/errors/ApiError';

const router = express.Router();

const updateUserBodySchema = z.object({
    displayName: z.string().min(1).optional(),
    bio: z.string().min(1).optional(),
    avatar: z.string().url().optional(),
});

const userAddressSchema = z.object({
    address: z.string().refine(isValidPublicKey, {
        message: 'Invalid wallet address',
    }),
});

/**
 * GET /api/users/:address
 * Get user profile by wallet address.
 * PUBLIC - no auth required
 */
router.get('/:address', async (req, res, next) => {
    try {
        const { address } = userAddressSchema.parse(req.params);

        const user = await prisma.user.findUnique({
            where: { walletAddress: address },
            select: {
                id: true,
                walletAddress: true,
                displayName: true,
                bio: true,
                avatar: true,
                createdAt: true,
            },
        });

        if(!user) {
            throw new NotFoundError('User not found');
        }

        res.json({
            success: true,
            user 
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return next(new BadRequestError(error.issues.map(e => e.message).join(', ')));
        }
        console.error("Get user error:", (error as Error).message);
        next(error);
    }
});

/**
 * PUT /api/users/:address
 * Update user profile
 * PROTECTED - Requires authentication and ownership
 */
router.put('/:address', authenticate, requireOwnership("address"), async (req, res, next) => {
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
              updatedAt: true,
            },
          });
        return res.json({
            success: true,
            user: updatedUser 
        });
        } catch (error) {
            if (error instanceof z.ZodError) {
                return next(new BadRequestError(error.issues.map(e => e.message).join(', ')));
            }
            console.error("Update user error:", (error as Error).message);
            next(error);
        }});


/**
 * GET /api/users/:address/vaults
 * Get vaults created by user (as copier or master)
 * PUBLIC - no auth required
 */
router.get('/:address/vaults', async (req, res, next) => {
    try {
        const { address } = userAddressSchema.parse(req.params);

        const user = await prisma.user.findUnique({
            where: { walletAddress: address },
            include: {
                vaults: {
                    include: {
                        master: {
                            select: {
                                walletAddress: true,
                                displayName: true,
                                avatar: true
                            },
                        },
                    },
                },
                masterVaults: {
                    include: {
                        copier: {
                            select: {
                                walletAddress: true,
                                displayName: true,
                                avatar: true
                            },
                        },
                    },
                },
            },
        });

        if (!user) {
            throw new NotFoundError('User not found');
        }

        res.json({
            success: true,
            vaultsAsCopier: user.vaults,
            vaultsAsMaster: user.masterVaults
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return next(new BadRequestError(error.issues.map(e => e.message).join(', ')));
        }
        console.error('Get user vaults error:', (error as Error).message);
        next(error);
    }
});

export default router;