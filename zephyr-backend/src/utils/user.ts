/**
 * Generate a default avatar URL for a user based on their wallet address.
 * Uses DiceBear's multiavatar style for unique, deterministic avatars.
 * 
 * @param walletAddress The user's Solana wallet address
 * @returns A URL to a deterministic SVG avatar
 */
export function getDefaultAvatar(walletAddress: string): string {
  // Using 'identicon' or 'multiavatar' from DiceBear
  // encodeURIComponent is used to ensure the wallet address is safe in the URL
  return `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(walletAddress)}`;
}
