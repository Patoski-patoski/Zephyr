// backend/services/repository/MasterVaultRepository

import {
  prisma,
  MasterExecutionVaultModel,
  MasterExecutionVaultCreateInput,
  MasterExecutionVaultUpdateInput,
} from "@zephyr/db";

/**
 * MasterVaultRepository encapsulates database operations for master
 * execution vaults. It offers a focused interface for creating, querying,
 * and updating master vault records.
 */
class MasterVaultRepository {
  /**
   * Create a new master execution vault record.
   * This persists a master vault with the given configuration and relationships.
   */
  public async createMasterVault(
    data: MasterExecutionVaultCreateInput,
  ): Promise<MasterExecutionVaultModel> {
    return prisma.masterExecutionVault.create({ data });
  }

  /**
   * Find a master vault by its PDA.
   * Returns null when there is no master vault associated with
   * the provided address.
   */
  public async findMasterVaultByPda(vaultPda: string): Promise<any | null> {
    return prisma.masterExecutionVault.findUnique({
      where: { vaultPda },
      include: {
        user: {
          select: { walletAddress: true, displayName: true, avatar: true, isVerified: true },
        },
      },
    });
  }

  /**
   * Find a master vault by the master trader's wallet address.
   * This is useful when treating the master wallet as the primary
   * lookup key for its vault.
   */
  public async findMasterVaultByWallet(
    masterWallet: string,
  ): Promise<any | null> {
    return prisma.masterExecutionVault.findUnique({
      where: { masterWallet },
      include: {
        _count: {
          select: { copierVaults: true },
        },
      },
    });
  }

  /**
   * Update an existing master vault identified by its PDA.
   * It applies the provided changes and returns the updated master vault record.
   */
  public async updateMasterVault(
    vaultPda: string,
    data: MasterExecutionVaultUpdateInput,
  ): Promise<MasterExecutionVaultModel> {
    return prisma.masterExecutionVault.update({
      where: { vaultPda },
      data,
    });
  }

  /**
   * Get all master execution vaults in the system.
   * This returns an unfiltered list of master vault records for
   * batch or administrative operations.
   */
  public async getAllMasterVaults(): Promise<MasterExecutionVaultModel[]> {
    return prisma.masterExecutionVault.findMany();
  }
}

export const masterVaultRepository = new MasterVaultRepository();
