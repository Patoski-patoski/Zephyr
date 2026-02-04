import { prisma } from "../../database/client";
import {
  CopierVaultModel,
  CopierVaultCreateInput,
  CopierVaultUpdateInput
} from "../../generated/prisma/models";

class CopierVaultRepository {
  public async createCopierVault(
    data: CopierVaultCreateInput
  ): Promise<CopierVaultModel> {
    return prisma.copierVault.create({ data });
  }

  public async findCopierVaultByPda(
    vaultPda: string
  ): Promise<CopierVaultModel | null> {
    return prisma.copierVault.findUnique({
      where: { vaultPda },
    });
  }

  public async findCopierVaultsByCopierWallet(
    copierWallet: string
  ): Promise<CopierVaultModel[]> {
    return prisma.copierVault.findMany({
      where: { copierWallet },
    });
  }

  public async findCopierVaultsByMasterVault(
    masterExecutionVaultId: string
  ): Promise<CopierVaultModel[]> {
    return prisma.copierVault.findMany({
      where: { masterExecutionVaultId },
    });
  }

  public async updateCopierVault(
    vaultPda: string,
    data: CopierVaultUpdateInput
  ): Promise<CopierVaultModel> {
    return prisma.copierVault.update({
      where: { vaultPda },
      data,
    });
  }

  public async getAllCopierVaults(): Promise<CopierVaultModel[]> {
    return prisma.copierVault.findMany();
  }
}

export const copierVaultRepository = new CopierVaultRepository();
