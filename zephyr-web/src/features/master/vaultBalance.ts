import { Connection, PublicKey } from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token";

export const WSOL_MINT = new PublicKey(
  "So11111111111111111111111111111111111111112",
);
export const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);
export const ATA_PROGRAM_ID = ASSOCIATED_TOKEN_PROGRAM_ID;

export function deriveWsolAta(vaultPda: PublicKey): PublicKey {
  const [ata] = PublicKey.findProgramAddressSync(
    [vaultPda.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), WSOL_MINT.toBuffer()],
    ATA_PROGRAM_ID,
  );
  return ata;
}

export function lamportsToSol(lamports: number): number {
  return lamports / 1e9;
}

export function tokenAmountToSol(rawAmount: string, decimals: number): number {
  return parseFloat(rawAmount) / Math.pow(10, decimals);
}

/**
 * Sum native SOL (lamports) and wSOL (raw token amount) balances into
 * a single SOL-denominated figure. Both inputs are converted using
 * 1 SOL = 1e9 base units.
 */
export function sumSolBalance(
  nativeLamports: number,
  wsolAmount: { amount: string; decimals: number } | null,
): number {
  const native = lamportsToSol(nativeLamports);
  if (!wsolAmount) return native;
  return native + tokenAmountToSol(wsolAmount.amount, wsolAmount.decimals);
}

export async function getVaultTotalSolBalance(
  connection: Connection,
  vaultPda: PublicKey,
): Promise<number> {
  const nativeLamports = await connection.getBalance(vaultPda);
  const wsolAta = deriveWsolAta(vaultPda);
  let wsolAmount: { amount: string; decimals: number } | null = null;
  try {
    const info = await connection.getTokenAccountBalance(wsolAta);
    wsolAmount = { amount: info.value.amount, decimals: info.value.decimals };
  } catch {
    // ATA does not exist or has no balance — treat as 0 wSOL.
  }
  return sumSolBalance(nativeLamports, wsolAmount);
}
