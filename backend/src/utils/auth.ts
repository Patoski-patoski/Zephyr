import nacl from "tweetnacl";
import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";

// tweetnacl: Cryptographic library for signature verification
// bs58: Base58 encoding (Solana uses this)
// jsonwebtoken: JWT creation/verification

/**
 * Verify a Solana wallet signature.
 * @param walletAddress - The public key of the wallet (base58 string).
 * @param signature - The base58-encoded signature byte to verify (base58 or Uint8Array)
 * @param message - The original message that was signed.
 * @returns True if the signature is valid, false otherwise.
 */
export function verifySignature(
    publicKey: string,
    signature: string | Uint8Array,
    message: string
): boolean {
    try {
        // convert public key from base58 to Uint8Array
        const publicKeyBytes = new PublicKey(publicKey).toBytes();

        // convert signature to Uint8Array if it's a string
        const signatureBytes = typeof signature === "string"
        ? bs58.decode(signature)
        : signature;

        // convert message to Uint8Array
        const messageBytes = new TextEncoder().encode(message);

        // verify signature
        const isValid = nacl.sign.detached.verify(
            messageBytes,
            signatureBytes,
            publicKeyBytes
        );
        return isValid;

    } catch (error) {
        console.error("Error verifying signature:", error);
        return false;
    }
}

/**
 * Generate a nonce message for signing.
 * Format: "Sign this message to authenticate with Zephyr: {nonce}"
 * @returns message string and nonce
 */
export function generateAuthMessage(): { message: string; nonce: string } {
    const nonce = generateNonce();
    const message = `Sign this message to authenticate with Zephyr.
Nonce: ${nonce}
Timestamp: ${new Date().toISOString()}

This signature will not cost any SOL and can be used to verify your identity.`;
    return { message, nonce };
}

/**
 * Generate a random nonce.
 * @returns nonce string
 */
function generateNonce(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return bs58.encode(array);
}

/**
 * Validate Solana public key format.
 * @param publicKey - The public key string to validate.
 * @returns True if valid, false otherwise.
 */
export function isValidPublicKey(publicKey: string): boolean {
    try{
        new PublicKey(publicKey);
        return true;
    } catch {
        return false;
    }
}