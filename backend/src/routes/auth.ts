import express from 'express';
import { generateToken } from '../utils/jwt';
import { 
    verifySignature,
    isValidPublicKey,
    generateAuthMessage 
} from '../utils/auth';

import { prisma } from '../database/client';

const router = express.Router();

/**
 * POST /api/auth/nonce
 * Generate a nonce message for the client to sign.
 */
router.post('/nonce', async (req, res) => {
    try{
        const { walletAddress } = req.body;

        // Validate wallet address
        if(!walletAddress || !isValidPublicKey(walletAddress)) {
            return res.status(400).json({
                error: 'Invalid wallet address'
            });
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
        return res.status(500).json({
            error: 'Failed to generate nonce'
        });
    }
});

/**
 * POST /api/auth/verify
 * Verify the signed message and issue a JWT.
 */
router.post('/verify', async (req, res) => {
    try{
        const { walletAddress, signature, message } = req.body;

        // Validate inputs
        const isValid = verifySignature(
            walletAddress,
            signature,
            message
        );

        if(!isValid) {
            return res.status(401).json({
                error: 'Invalid signature'
            });
        }

        // Check if user exists, if not create
        let user = await prisma.user.findUnique({
            where: { walletAddress }
        });

        if(!user) {
            user = await prisma.user.create({
                data: { 
                    walletAddress,
                    displayName: `User_${walletAddress.slice(0,4)}`,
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
        res.status(500).json({
            error: 'Authentication failed'
        });
    }
});

/**
 * GET /api/auth/me
 * Get current authenticated user info.
 */
router.get('/me', async (req, res) => {
    // this route should be protected by auth middleware
    res.json({
        message: 'This endpoint requires authentication'
    });
});

export default router;