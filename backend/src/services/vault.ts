import { prisma } from "../database/client";
import logger from "../config/logger";
import solanaService from "./solana";
import { logPerformance } from "../utils/performanceLogger";
import { createChildLogger } from '../config/logger';


const log = createChildLogger('VaultService');

/**
* sync vault data from on-chain to database
* @param vaultAddress string
* @return vault object from database or null if not found on-chain
*/
export async function syncVaultFromChain(
  vaultAddress: string,
  customName?: string,
) {
 try {
   // fetch vault account data from on-chain
   log.info('Starting vault sync', { vaultAddress });
   const vaultData = await logPerformance(
    `getVaultAccount:${vaultAddress}`,
    () => solanaService.getVaultAccount(vaultAddress)
  );
   
   if (!vaultData) {
     logger.warn(`⚠️ Vault ${vaultAddress} not found on-chain`);
     
     // Optional: Mark vault as unconfirmed in DB
     const existingVault = await prisma.vault.findUnique({
       where: { vaultAddress },
     });
     
     if (existingVault) {
       await prisma.vault.update({
         where: { vaultAddress },
         data: { 
           status: 'unconfirmed',
         },
       });
       logger.info(`Marked vault ${vaultAddress} as unconfirmed in database`);
     }
     
     return null; // Return null instead of throwing
   }

   // Get balance from on-chain (now returns bigint)
   const balanceLamports = await logPerformance(
    `getBalance:${vaultAddress}`,
    () => solanaService.getBalance(vaultAddress)
  );

   // find copier and master users in database
   let copierUser = await prisma.user.upsert({
     where: { walletAddress: vaultData.copier.toString() },
     update: {},
     create: {
       walletAddress: vaultData.copier.toString(),
       displayName: `Copier_${vaultData.copier.toString().slice(0, 5)}`,
     },
   });

   let masterUser = await prisma.user.upsert({
     where: { walletAddress: vaultData.master.toString() },
     update: {}, 
     create: {
       walletAddress: vaultData.master.toString(),
       displayName: `Master_${vaultData.master.toString().slice(0, 5)}`,
     },
   });

   const vault = await logPerformance(
    `prisma.vault.upsert:${vaultAddress}`,
    () => prisma.vault.upsert({
      where: { vaultAddress },
      update: {
        balance: balanceLamports,
        totalDeposited: BigInt(vaultData.totalDeposited.toString()),
        maxLossPct: vaultData.riskParams.maxLossPct,
        maxTradeSizePct: vaultData.riskParams.maxTradeSizePct,
        maxDrawdownPct: vaultData.riskParams.maxDrawdownPct,
        isPaused: vaultData.isPaused,
        status: 'confirmed',
      },
      create: {
        vaultAddress,
        customName: customName || `Vault ${vaultAddress.slice(0, 4)}...${vaultAddress.slice(-4)}`,
        copierId: copierUser.id,
        masterId: masterUser.id,
        balance: balanceLamports,
        totalDeposited: BigInt(vaultData.totalDeposited.toString()),
        maxLossPct: vaultData.riskParams.maxLossPct,
        maxTradeSizePct: vaultData.riskParams.maxTradeSizePct,
        maxDrawdownPct: vaultData.riskParams.maxDrawdownPct,
        isPaused: vaultData.isPaused,
        status: 'confirmed',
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
    })
  );
   
   log.info('✅ Vault sync successful', { vaultAddress });
   return vault;
   
 } catch (error) {
   log.error('❌ Vault sync failed', { vaultAddress, error });
   // Return null instead of throwing - allows bulk sync to continue
   return null;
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