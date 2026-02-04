// backend/services/repository/MasterVaultRepository

import { prisma } from "../../database/client";
import {
  MasterExecutionVaultModel,
  MasterExecutionVaultCreateInput,
  MasterExecutionVaultUpdateInput
} from "../../generated/prisma/models";

class MasterVaultRepository {
  public async createMasterVault(
    data: MasterExecutionVaultCreateInput
  ): Promise<MasterExecutionVaultModel> {
    return prisma.masterExecutionVault.create({ data });
  }

  public async findMasterVaultByPda(
    vaultPda: string
  ): Promise<MasterExecutionVaultModel | null> {
    return prisma.masterExecutionVault.findUnique({
      where: { vaultPda },
    });
  }

  public async findMasterVaultByWallet(
    masterWallet: string
  ): Promise<MasterExecutionVaultModel | null> {
    return prisma.masterExecutionVault.findUnique({
      where: { masterWallet },
    });
  }

  public async updateMasterVault(
    vaultPda: string,
    data: MasterExecutionVaultUpdateInput
  ): Promise<MasterExecutionVaultModel> {
    return prisma.masterExecutionVault.update({
      where: { vaultPda },
      data,
    });
  }

  public async getAllMasterVaults(): Promise<MasterExecutionVaultModel[]> {
    return prisma.masterExecutionVault.findMany();
  }
}

export const masterVaultRepository = new MasterVaultRepository();
