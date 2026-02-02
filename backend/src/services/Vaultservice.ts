import { prisma } from "../database/client";
import logger from "../config/logger";
import solanaService from "./SolanaService";
import { logPerformance } from "../utils/performanceLogger";
import { createChildLogger } from "../config/logger";
import { vaultRepository } from "./repository/VaultRepository";

const log = createChildLogger("VaultService");

export class VaultService {
  /**
   * Sync vault data from on-chain to database
   * @param vaultAddress string
   * @param customName optional custom name for the vault
   * @return vault object from database or null if not found on-chain
   */
  public async syncVaultFromChain(vaultAddress: string, customName?: string) {
    try {
      // Fetch vault account data from on-chain
      log.info("Starting vault sync", { vaultAddress });
      const vaultData = await logPerformance(
        `getVaultAccount:${vaultAddress}`,
        () => solanaService.getVaultAccount(vaultAddress),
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
              status: "unconfirmed",
            },
          });
          logger.info(
            `Marked vault ${vaultAddress} as unconfirmed in database`,
          );
        }

        return null; // Return null instead of throwing
      }

      // Get balance from on-chain (now returns bigint)
      const balanceLamports = await logPerformance(
        `getBalance:${vaultAddress}`,
        () => solanaService.getBalance(vaultAddress),
      );

      // Find copier and master users in database
      const copierUser = await this.upsertUser(vaultData.copier.toString());
      const masterUser = await this.upsertUser(vaultData.master.toString());

      const vault = await logPerformance(
        `prisma.vault.upsert:${vaultAddress}`,
        () =>
          this.upsertVault(
            vaultAddress,
            customName,
            balanceLamports,
            vaultData,
            copierUser.id,
            masterUser.id,
          ),
      );

      log.info("✅ Vault sync successful", { vaultAddress });
      return vault;
    } catch (error) {
      log.error("❌ Vault sync failed", { vaultAddress, error });
      // Return null instead of throwing - allows bulk sync to continue
      return null;
    }
  }

  /**
   * Upsert user in the database
   * @param walletAddress string
   * @return user object
   */
  private async upsertUser(walletAddress: string) {
    return await prisma.user.upsert({
      where: { walletAddress: walletAddress.toString() },
      update: {},
      create: {
        walletAddress: walletAddress.toString(),
        displayName: `User_${walletAddress.toString().slice(0, 5)}`,
      },
    });
  }

  /**
   * Upsert vault in the database
   * @param vaultAddress string
   * @param customName optional custom name for the vault
   * @param balanceLamports bigint
   * @param vaultData object containing vault details
   * @param copierId string
   * @param masterId string
   * @return vault object
   */
  private async upsertVault(
    vaultAddress: string,
    customName: string | undefined,
    balanceLamports: bigint,
    vaultData: any,
    copierId: string,
    masterId: string,
  ) {
    return await prisma.vault.upsert({
      where: { vaultAddress },
      update: {
        balance: balanceLamports,
        totalDeposited: BigInt(vaultData.totalDeposited.toString()),
        maxLossPct: vaultData.riskParams.maxLossPct,
        maxTradeSizePct: vaultData.riskParams.maxTradeSizePct,
        maxDrawdownPct: vaultData.riskParams.maxDrawdownPct,
        isPaused: vaultData.isPaused,
        status: "confirmed",
      },
      create: {
        vaultAddress,
        customName:
          customName ||
          `Vault ${vaultAddress.slice(0, 4)}...${vaultAddress.slice(-4)}`,
        copierId,
        masterId,
        balance: balanceLamports,
        totalDeposited: BigInt(vaultData.totalDeposited.toString()),
        maxLossPct: vaultData.riskParams.maxLossPct,
        maxTradeSizePct: vaultData.riskParams.maxTradeSizePct,
        maxDrawdownPct: vaultData.riskParams.maxDrawdownPct,
        isPaused: vaultData.isPaused,
        status: "confirmed",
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
  }

  /**
   * Calculate vault PnL percentage
   * @param vault object containing balance and totalDeposited
   * @return object with pnl and pnlPercentage
   */
  public calculatePnL(vault: { balance: bigint; totalDeposited: bigint }): {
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

  /**
   * Get vaults from the database with optional filters and pagination.
   * @param copierWalletAddress Optional copier wallet address to filter by.
   * @param masterWalletAddress Optional master wallet address to filter by.
   * @param limit Optional number of vaults to return.
   * @param cursor Optional cursor for pagination.
   * @returns Array of vault objects.
   */
  public async getVaults(
    copierWalletAddress?: string,
    masterWalletAddress?: string,
    limit?: number,
    cursor?: { createdAt: Date; id: string },
  ) {
    return await vaultRepository.findMany(
      copierWalletAddress,
      masterWalletAddress,
      limit,
      cursor,
    );
  }

  /**
   * Get a unique vault by its address.
   * @param vaultAddress The address of the vault to retrieve.
   * @returns The vault object or null if not found.
   */
  public async getVaultByAddress(vaultAddress: string) {
    return await vaultRepository.findUnique(vaultAddress);
  }
}

// Export an instance of the VaultService
const vaultService = new VaultService();
export default vaultService;
