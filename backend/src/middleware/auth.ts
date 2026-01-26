import { UnauthorizedError, ForbiddenError, InternalServerError } from "../utils/errors/ApiError";
import { Request, Response, NextFunction } from "express";
import { verifytoken, extractTokenFromHeader } from "../utils/jwt";
import { prisma } from "../database/client";

// Extend Express Request interface to include user
declare global {
    namespace Express{
        interface Request {
            user?: {
                id: string;
                walletAddress: string;
                displayName: string | null;
                bio: string | null;
                avatarUrl: string | null;
            }
        }
    }
}

/**
 * Middqleware to authenticate requests using JWT.
 * Extracts token from Authorization header, verifies it,
 * and attaches user info to req.user.
 */
export async function authenticate(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try{
        // Extract token from Authorization header
        const token = extractTokenFromHeader(req.headers.authorization);
        if(!token){
            throw new UnauthorizedError('No token provided');
        }

        // Verify token
        const payload = verifytoken(token);
        if(!payload){
            throw new UnauthorizedError('Invalid or expired token');
        }

        // Fetch user from database
        const user = await prisma.user.findUnique({
            where: {id: payload.userId},
            select: {
                id: true,
                walletAddress: true,
                displayName: true,
                bio: true,
                avatar: true
            }
        });

        if (!user) {
            throw new UnauthorizedError('The user associated with this token does not exist');
        }

        // Attach user to request object
        req.user = {
            id: user.id,
            walletAddress: user.walletAddress,
            displayName: user.displayName,
            bio: user.bio,
            avatarUrl: user.avatar
        };
        // continue to next middle/route handler
        next();
    } catch (error) {
        console.error("Authentication error:", (error as Error).message);
        next(new InternalServerError('An error occurred during authentication'));
    }
}

/**
 * Optional middleware - allows both authenticated and unauthenticated requests.
 * If a valid token is provided, attaches user info to req.user.
 * If no token or invalid token, continues without attaching user.
 */
export async function optionalAuthenticate(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {
    try{
        const token = extractTokenFromHeader(req.headers.authorization);
        if(token){
            const payload = verifytoken(token);
            if(payload){
                const user = await prisma.user.findUnique({
                    where: {id: payload.userId},
                    select: {
                        id: true,
                        walletAddress: true,
                        displayName: true,
                        bio: true,
                        avatar: true
                    }
                });

                if (user) {
                    req.user = {
                        id: user.id,
                        walletAddress: user.walletAddress,
                        displayName: user.displayName,
                        bio: user.bio,
                        avatarUrl: user.avatar
                    };
                }
            }
        }
        // continue to next middle/route handler
        next();
    } catch (error) {
        console.error("Optional authentication error:", (error as Error).message);
        // even on error, continue without user
        next();
    }
}

/**
 * middleware to check if autheenticated user owns a resource.
 * Use after authenticate() middleware.
 */
export function requireOwnership(walletAddressParam: string = 'address') {
    return (req: Request, res: Response, next: NextFunction): void => {
        if(!req.user){
            throw new UnauthorizedError('Authentication required to access this resource');
        }

        const targetWalletAddress = req.params[walletAddressParam];

        if(req.user.walletAddress !== targetWalletAddress){
            throw new ForbiddenError('You do not have permission to access this resource');
        }
        next();
    };
}