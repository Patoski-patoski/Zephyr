import express from 'express';
import { generateToken } from '../utils/jwt';
import { 
    verifySignature,
    isValidPublicKey,
    generateAuthMessage 
} from '../utils/auth';
import { authenticate } from '../middleware/auth';

import { prisma } from '../database/client';
import { use } from 'chai';

const router = express.Router();

/**
 * @swagger
 * /auth/nonce:
 *   post:
 *     summary: Generate a nonce for wallet authentication
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - walletAddress
 *             properties:
 *               walletAddress:
 *                 type: string
 *                 description: The public key of the user's Solana wallet.
 *             example:
 *               walletAddress: "B4aH4qnZtG3zEj1E1k16Bax48a9GT4t3p3cXs2a1Z2rZ"
 *     responses:
 *       '200':
 *         description: Nonce and message generated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   description: The challenge message to be signed by the user's wallet.
 *                 nonce:
 *                   type: string
 *                   description: The unique, single-use nonce.
 *       '400':
 *         description: Invalid or missing wallet address.
 *       '500':
 *         description: Internal server error.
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

        if (!walletAddress || !signature || !message) {
            return res.status(400).json({
                error: 'Missing required fields: walletAddress, signature, or message'
            });
        }

        if(!isValidPublicKey(walletAddress)) {
            return res.status(400).json({
                error: 'Invalid wallet address'
            });
        }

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
        res.status(500).json({
            error: 'Authentication failed'
        });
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
router.post('/refresh', authenticate, async (req, res) => {
    try {
        if (!req.user){
            return res.status(401).json({
                error: 'Authentication required',
                message: 'No user information found in request'
            });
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
        res.status(500).json({
            error: 'Failed to refresh token'
        });   
    }
});

export default router;