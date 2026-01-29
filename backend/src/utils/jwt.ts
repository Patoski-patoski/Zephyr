import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || "jesus_is_the_secret_key";
const JWT_EXPIRATION = '7d'; // tokens valid for 7 days

/**
 * JWT Payload interface
 */
export interface JWTPayload {
    walletAddress: string;
    userId: string;
    iat?: number;
    exp?: number;
}

/**
 * Generate a JWT for authenticated user.
 * @param payload - The payload to include in the JWT.
 * @returns Signed JWT string.
 */
export function generateToken(payload: Omit<JWTPayload, 'iat' | 'exp'>): string {
    return jwt.sign(payload, JWT_SECRET, {
        expiresIn: JWT_EXPIRATION
    });
}
 
/**
 * Verify and decode a JWT.
 * @param token - The JWT string to verify.
 * @returns Decoded JWT payload or null.
 * @throws Error if token is invalid or expired.
 */
export function verifytoken(token: string): JWTPayload | null {
    try{
        const decoded = jwt.verify(token, JWT_SECRET) as JWTPayload;
        return decoded;
    } catch (error) {
        return null;
    }
}

/**
 * Extract token from Authorization header.
 * Format: "Bearer {token}"
 * @param authHeader - The Authorization header value.
 * @returns Extracted token string or null.
 */
export function extractTokenFromHeader(authHeader?: string): string | null {
    if(!authHeader) return null;

    const parts = authHeader.split(' ');
    
    if(parts.length != 2 || parts[0] !== 'Bearer') {
        return null;
    }

    return parts[1];
}