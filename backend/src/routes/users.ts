import express from 'express';
import { authenticate, requireOwnership } from '../middleware/auth';
import { prisma } from '../database/client';
import { isValidPublicKey } from '../utils/auth';
import { BadRequestError, NotFoundError, InternalServerError } from '../utils/errors/ApiError';

const router = express.Router();

/**
 * GET /api/users/:address
 * Get user profile by wallet address.
 * PUBLIC - no auth required
 */
router.get('/:address', async (req, res, next) => {
    try {
        const rawAddress = req.params.address;
        const address = Array.isArray(rawAddress) ? rawAddress[0] : rawAddress;

        if(!isValidPublicKey(address)) {
            throw new BadRequestError('Invalid wallet address');
        }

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
        console.error("Get user error:", (error as Error).message);
        next(new InternalServerError('Failed to fetch user'));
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
        const { displayName, bio, avatar } = req.body;

        // validates inputs
        if(displayName && typeof displayName !== 'string') {
            throw new BadRequestError('Invalid displayName');
        }
        if(bio && typeof bio !== 'string') {
            throw new BadRequestError('Invalid bio');
        }
        if(avatar && typeof avatar !== 'string') {
            throw new BadRequestError('Invalid avatar URL');
        }

        // update user
        const updatedUser = await prisma.user.update({
            where: { walletAddress: address },
            data: {
                ...(displayName !== undefined && { displayName }),
                ...(bio !== undefined && { bio }),
                ...(avatar !== undefined && { avatar }),
            },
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
            console.error("Update user error:", (error as Error).message);
            next(new InternalServerError('Failed to update user'));
        }});


/**
 * GET /api/users/:address/vaults
 * Get vaults created by user (as copier or master)
 * PUBLIC - no auth required
 */
router.get('/:address/vaults', async (req, res, next) => {
    try {
        const { address } = req.params;

        if(!isValidPublicKey(address)) {
            throw new BadRequestError('Invalid wallet address');
        }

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
        console.error('Get user vaults error:', (error as Error).message);
        next(new InternalServerError('Failed to fetch user vaults'));
    }
});

export default router;