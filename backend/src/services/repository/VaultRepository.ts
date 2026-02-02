import { prisma } from "../../database/client";
import { Prisma } from "../../generated/prisma/client";
import { VaultStatus } from "../../generated/prisma/enums";



export class VaultRepository {
  public async upsertVault(
    vaultAddress: string,
    copierId: string,
    masterId: string,
    vaultData: any, // This type will need to be refined based on actual Anchor output
    balanceLamports: bigint,
    customName?: string,
  ): Promise<Prisma.VaultModel> {
    return prisma.vault.upsert({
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
        copierId: copierId,
        masterId: masterId,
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
    });
  }

  public async findUnique(vaultAddress: string): Promise<Prisma.VaultModel | null> {
    return prisma.vault.findUnique({
      where: { vaultAddress },
      include: {
        copier: { select: { walletAddress: true, displayName: true, avatar: true } },
        master: { select: { walletAddress: true, displayName: true, avatar: true } },
      },
    });
  }

  public async updateStatus(vaultAddress: string, status: VaultStatus): Promise<Prisma.VaultModel> {
    return prisma.vault.update({
      where: { vaultAddress },
      data: { status },
    });
  }

  public async findMany(
    copierWalletAddress?: string,
    masterWalletAddress?: string,
    limit: number = 20,
    cursor?: { createdAt: Date; id: string },
  ): Promise<Prisma.VaultModel[]> {
    const where: any = {};

    if (copierWalletAddress) where.copier = { walletAddress: copierWalletAddress };
    if (masterWalletAddress) where.master = { walletAddress: masterWalletAddress };

    return prisma.vault.findMany({
      where,
      take: limit + 1,
      ...(cursor && {
        cursor: {
          createdAt_id: {
            createdAt: cursor.createdAt,
            id: cursor.id,
          },
        },
        skip: 1,
      }),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: {
        copier: {
          select: {
            walletAddress: true,
            displayName: true,
            avatar: true,
          },
        },
        master: {
          select: {
            walletAddress: true,
            displayName: true,
            avatar: true,
          },
        },
      },
    });
  }

  public async findVaultsForUser(walletAddress: string): Promise<{ vaultsAsCopier: Prisma.VaultModel[]; vaultsAsMaster: Prisma.VaultModel[] }> {
    const vaultsAsCopier = await prisma.vault.findMany({
      where: { copier: { walletAddress } },
      include: {
        copier: { select: { walletAddress: true, displayName: true, avatar: true } },
        master: { select: { walletAddress: true, displayName: true, avatar: true } },
      },
    });

    const vaultsAsMaster = await prisma.vault.findMany({
      where: { master: { walletAddress } },
      include: {
        copier: { select: { walletAddress: true, displayName: true, avatar: true } },
        master: { select: { walletAddress: true, displayName: true, avatar: true } },
      },
    });

    return { vaultsAsCopier, vaultsAsMaster };
  }
}

export const vaultRepository = new VaultRepository();
