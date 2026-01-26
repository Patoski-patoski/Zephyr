import express from 'express';
import { generateToken } from '../utils/jwt';
import {
    verifySignature,
    isValidPublicKey,
    generateAuthMessage
} from '../utils/auth';
import { authenticate } from '../middleware/auth';
import { BadRequestError, UnauthorizedError, InternalServerError } from '../utils/errors/ApiError';

import { prisma } from '../database/client';

const router = express.Router();
/**
 * POST /api/auth/nonce
 * Generate a nonce message for the client to sign.
 */
router.post('/nonce', async (req, res, next) => {
    try{
        const { walletAddress } = req.body;

        // Validate wallet address
        if(!walletAddress || !isValidPublicKey(walletAddress)) {
            throw new BadRequestError('Invalid wallet address');
        }

        // Generate auth message
        const { message, nonce } = generateAuthMessage();

        // store nonce temporarily( you could use Redis for production)
        // for now, we'll just return it and verify in the next step
        return res.json({
            message,
            nonce
        });
    } catch (error) {
        console.error("Error generating nonce:", error);
        next(new InternalServerError('Failed to generate nonce'));
    }
});

/**
 * POST /api/auth/verify
 * Verify the signed message and issue a JWT.
 */
router.post('/verify', async (req, res, next) => {
    try{
        const { walletAddress, signature, message } = req.body;

        if (!walletAddress || !signature || !message) {
            throw new BadRequestError('Missing required fields: walletAddress, signature, or message');
        }

        if(!isValidPublicKey(walletAddress)) {
            throw new BadRequestError('Invalid wallet address');
        }

        // Validate inputs
        const isValid = verifySignature(
            walletAddress,
            signature,
            message
        );

        if(!isValid) {
            throw new UnauthorizedError('Invalid signature');
        }

        // Check if user exists, if not create
        let user = await prisma.user.findUnique({
            where: { walletAddress }
        });

        if(!user) {
            user = await prisma.user.create({
                data: { 
                    walletAddress,
                    displayName: `User_${walletAddress.slice(0, 5)}`,
                },
            });
        }

        // Generate JWT 
        const token = generateToken({
            walletAdress: user.walletAddress,
            userId: user.id
        });

        res.json({
            success: true,
            token,
            user: {
                id: user.id,
                walletAddress: user.walletAddress,
                displayName: user.displayName,
                bio: user.bio,
                avatar: user.avatar
            },
        });
    } catch (error) {
        console.error("Error verifying signature:", (error as Error).message);
        next(new InternalServerError('Authentication failed'));
    }
});

/**
 * GET /api/auth/me
 * Get current authenticated user info.
 */
router.get('/me', authenticate, async (req, res) => {
    // this route should be protected by auth middleware
    res.json({
        success: true,
        user: req.user
    });
});

/**
 * POST /api/auth/refresh
 * Refresh JWT token.
 * PROTECTED ROUTE - Requires authentication
 */
router.post('/refresh', authenticate, async (req, res, next) => {
    try {
        if (!req.user){
            throw new UnauthorizedError('No user information found in request');
        }

        // Generate new JWT
        const token = generateToken({
            walletAdress: req.user.walletAddress,
            userId: req.user.id
        });

        res.json({
            success: true,
            token
        });
        } catch (error) {
            console.error("Token refresh error", (error as Error).message);
            next(new InternalServerError('Failed to refresh token'));
        }});

export default router;