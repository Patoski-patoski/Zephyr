import { Connection, PublicKey } from "@solana/web3.js";

export const WSOL_MINT = new PublicKey(
  "So11111111111111111111111111111111111111112",
);
export const TOKEN_PROGRAM_ID = new PublicKey(
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
);

export async function getVaultTotalSolBalance(
  connection: Connection,
  vaultPda: PublicKey,
): Promise<number> {
  const nativeLamports = await connection.getBalance(vaultPda);
  
  const [wsolAta] = PublicKey.findProgramAddressSync(
    [vaultPda.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), WSOL_MINT.toBuffer()],
    new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"),
  );
  
  let wsolAmount = 0;
  try {
    const info = await connection.getTokenAccountBalance(wsolAta);
    wsolAmount = Number(info.value.uiAmount || 0);
  } catch {
    // ATA does not exist — treat as 0 wSOL.
  }
  
  return (nativeLamports / 1e9) + wsolAmount;
}
