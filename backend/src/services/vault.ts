import { PublicKey } from "@solana/web3.js";
import { prisma } from "../database/client";
import { getVaultPDA, getVaultAccount, getBalance } from "./solana";
import { BN } from "@coral-xyz/anchor"; // Import BN for toBigInt() conversion

/**
 * sync vault data from on-chain to database
 * @param vaultAddress string
 * @return vault object from database
 */
export async function syncVaultFromChain(vaultAddress: string) {
  try {
    // fetch vault account data from on-chain
    const vaultData = await getVaultAccount(vaultAddress);
    if (!vaultData) {
      throw new Error("Vault account not found on-chain");
    }
    // Get balance from on-chain (now returns bigint)
    const balanceLamports = await getBalance(vaultAddress);

    // find copier and master users in database
    let copierUser = await prisma.user.upsert({
      where: { walletAddress: vaultData.copier.toString() },
      update: {}, // No specific update needed if user exists
      create: {
        walletAddress: vaultData.copier.toString(),
        displayName: `Copier_${vaultData.copier.toString().slice(0, 5)}`,
      },
    });

    let masterUser = await prisma.user.upsert({
      where: { walletAddress: vaultData.master.toString() },
      update: {}, // No specific update needed if user exists
      create: {
        walletAddress: vaultData.master.toString(),
        displayName: `Master_${vaultData.master.toString().slice(0, 5)}`,
      },
    });

    const vault = await prisma.vault.upsert({
      where: { vaultAddress },
      update: {
        balance: balanceLamports, // Directly use bigint
        totalDeposited: BigInt(vaultData.totalDeposited.toString()), // Correct BN to BigInt conversion
        maxLossPct: vaultData.riskParams.maxLossPct,
        maxTradeSizePct: vaultData.riskParams.maxTradeSizePct,
        maxDrawdownPct: vaultData.riskParams.maxDrawdownPct,
        isPaused: vaultData.isPaused,
      },
      create: {
        vaultAddress,
        copierId: copierUser.id,
        masterId: masterUser.id,
        balance: balanceLamports, // Directly use bigint
        totalDeposited: BigInt(vaultData.totalDeposited.toString()), // Correct BN to BigInt conversion
        maxLossPct: vaultData.riskParams.maxLossPct,
        maxTradeSizePct: vaultData.riskParams.maxTradeSizePct,
        maxDrawdownPct: vaultData.riskParams.maxDrawdownPct,
        isPaused: vaultData.isPaused,
      },
      include: {
        copier: {
          select: {
            id: true,
            walletAddress: true,
            displayName: true,
            avatar: true,
          },
        },
        master: {
          select: {
            id: true,
            walletAddress: true,
            displayName: true,
            avatar: true,
          },
        },
      },
    });
    return vault;
  } catch (error) {
    console.error("Error syncing vault from chain:", error);
    throw error;
  }
}

/**
 * Calculate vault PnL percentage
 * @param vault object containing balance and totalDeposited
 * @return object with pnl and pnlPercentage
 */
export function calculatePnL(vault: {
  balance: bigint;
  totalDeposited: bigint;
}): {
  pnl: bigint;
  pnlPercentage: number;
} {
  const pnl = vault.balance - vault.totalDeposited;
  const pnlPercentage =
    vault.totalDeposited > 0n
      ? Number((pnl * 10000n) / vault.totalDeposited) / 100
      : 0;

  return { pnl, pnlPercentage };
}
