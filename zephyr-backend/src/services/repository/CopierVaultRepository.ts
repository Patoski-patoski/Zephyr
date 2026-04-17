// backend/services/repository/CoperVaultRepository

import {
  prisma,
  CopierVaultModel,
  CopierVaultCreateInput,
  CopierVaultUpdateInput,
} from "@zephyr/db";

/**
 * CopierVaultRepository encapsulates all persistence operations for
 * copier vaults. It provides a focused interface for creating,
 * querying, and updating copier vault records in the database.
 */
class CopierVaultRepository {
  /**
   * Create a new copier vault record.
   * This persists a copier vault with the provided configuration and
   * relationships.
   */
  public async createCopierVault(data: CopierVaultCreateInput): Promise<CopierVaultModel> {
    return prisma.copierVault.create({ data });
  }

  /**
   * Find a single copier vault by its PDA with related copier and master
   * information. Returns null when no matching vault exists for the
   * given address.
   */
  public async findCopierVaultByPda(vaultPda: string): Promise<CopierVaultModel | null> {
    return prisma.copierVault.findUnique({
      where: { vaultPda },
      include: {
        copier: {
          select: {
            walletAddress: true,
            displayName: true,
            avatar: true,
          },
        },
        masterExecutionVault: {
          select: {
            vaultPda: true,
            masterWallet: true,
            user: {
              select: {
                displayName: true,
                avatar: true,
                isVerified: true,
              },
            },
          },
        },
      },
    });
  }

  /**
   * Find all copier vaults owned by a specific copier wallet.
   * This returns a list of vaults where the wallet acts as the copier.
   */
  public async findCopierVaultsByCopierWallet(copierWallet: string): Promise<CopierVaultModel[]> {
    return prisma.copierVault.findMany({
      where: { copierWallet },
    });
  }

  /**
   * Find all copier vaults linked to a particular master execution vault.
   * It is typically used to see which copiers follow a given master strategy.
   */
  public async findCopierVaultsByMasterVault(
    masterExecutionVaultId: string,
  ): Promise<CopierVaultModel[]> {
    return prisma.copierVault.findMany({
      where: { masterExecutionVaultId },
    });
  }

  /**
   * Find all active (non-paused) copier vaults linked to a particular master.
   * Required for the on-chain atomic fan-out path in call_trade.
   */
  public async findActiveCopierVaultsByMasterVault(
    masterExecutionVaultId: string,
  ): Promise<CopierVaultModel[]> {
    return prisma.copierVault.findMany({
      where: {
        masterExecutionVaultId,
        isPaused: false,
      },
    });
  }

  /**
   * Update a copier vault identified by its PDA.
   * It applies the provided changes and returns the updated vault record.
   */
  public async updateCopierVault(
    vaultPda: string,
    data: CopierVaultUpdateInput,
  ): Promise<CopierVaultModel> {
    return prisma.copierVault.update({
      where: { vaultPda },
      data,
    });
  }

  /**
   * Get all copier vaults in the system.
   * This returns an unfiltered list of copier vault records for
   * administrative or batch operations.
   */
  public async getAllCopierVaults(): Promise<CopierVaultModel[]> {
    return prisma.copierVault.findMany();
  }
}

export const copierVaultRepository = new CopierVaultRepository();
