// backend/src/services/TradeService.ts

import { prisma, TradeStatus, VaultType } from "@zephyr/db";
import { logger } from "@zephyr/core";
import { Decimal } from "@prisma/client/runtime/client";

const log = logger.child({ module: "TradeService" });

export interface TradeFilters {
  vaultPda?: string;
  vaultType?: VaultType;
  masterExecutionVaultId?: string;
  copierVaultId?: string;
  masterTradeId?: string;
  status?: TradeStatus;
  startDate?: Date;
  endDate?: Date;
}

export interface TradeStats {
  totalTrades: number;
  totalVolume: Decimal;
  totalVolumeUsd: Decimal;
  winningTrades: number;
  losingTrades: number;
  pendingTrades: number;
}

class TradeService {
  async getTradeBySignature(signature: string) {
    return prisma.trade.findUnique({
      where: { signature },
      include: {
        masterExecutionVault: {
          select: {
            vaultPda: true,
            masterWallet: true,
            user: { select: { displayName: true, avatar: true } },
          },
        },
        copierVault: {
          include: { copier: { select: { displayName: true, avatar: true } } },
        },
      },
    });
  }

  async getTradeWithTierBySignature(signature: string) {
    return prisma.trade.findUnique({
      where: { signature },
      include: {
        masterExecutionVault: {
          select: {
            vaultPda: true,
            masterWallet: true,
            user: { select: { displayName: true, avatar: true } },
          },
        },
        copierVault: {
          include: { copier: { select: { displayName: true, avatar: true } } },
        },
      },
    });
  }

  async getTradesByVault(vaultPda: string, limit = 50, offset = 0) {
    return prisma.trade.findMany({
      where: { vaultPda },
      orderBy: { executedAt: "desc" },
      take: limit,
      skip: offset,
      include: {
        masterExecutionVault: {
          select: {
            vaultPda: true,
            masterWallet: true,
            user: { select: { displayName: true, avatar: true } },
          },
        },
        copierVault: {
          include: { copier: { select: { displayName: true, avatar: true } } },
        },
        copiedTrades: true,
      },
    });
  }

  async getCopiedTrades(masterTradeId: string) {
    return prisma.trade.findMany({
      where: { masterTradeId },
      include: {
        copierVault: {
          include: { copier: { select: { displayName: true, avatar: true, walletAddress: true } } },
        },
      },
    });
  }

  async getTradesByCopierVault(copierVaultId: string, limit = 50, offset = 0) {
    return prisma.trade.findMany({
      where: { copierVaultId },
      orderBy: { executedAt: "desc" },
      take: limit,
      skip: offset,
      include: {
        masterExecutionVault: {
          select: {
            vaultPda: true,
            masterWallet: true,
            user: { select: { displayName: true, avatar: true } },
          },
        },
      },
    });
  }

  async getTradesByMasterVault(masterExecutionVaultId: string, limit = 50, offset = 0) {
    return prisma.trade.findMany({
      where: { masterExecutionVaultId, vaultType: VaultType.MASTER },
      orderBy: { executedAt: "desc" },
      take: limit,
      skip: offset,
      include: {
        copiedTrades: {
          include: {
            copierVault: {
              include: { copier: { select: { displayName: true, avatar: true } } },
            },
          },
        },
      },
    });
  }

  async getRecentTrades(limit = 20) {
    return prisma.trade.findMany({
      orderBy: { executedAt: "desc" },
      take: limit,
      include: {
        masterExecutionVault: {
          select: {
            vaultPda: true,
            masterWallet: true,
            user: { select: { displayName: true, avatar: true } },
          },
        },
        copierVault: {
          include: { copier: { select: { displayName: true, avatar: true } } },
        },
      },
    });
  }

  async getRecentTradesWithTier(limit = 20) {
    return prisma.trade.findMany({
      orderBy: { executedAt: "desc" },
      take: limit,
      include: {
        masterExecutionVault: {
          select: {
            masterWallet: true,
            vaultPda: true,
            currentTier: true,
            user: { select: { displayName: true, avatar: true } },
          },
        },
        copierVault: {
          include: { copier: { select: { displayName: true, avatar: true } } },
        },
      },
    });
  }

  async getTradeStats(vaultPda: string): Promise<TradeStats> {
    const trades = await prisma.trade.findMany({
      where: { vaultPda },
      select: {
        amountInDecimal: true,
        status: true,
      },
    });

    const SOL_PRICE_USD = new Decimal(150);
    const totalVolume = trades.reduce(
      (sum, t) => sum.add(t.amountInDecimal),
      new Decimal(0),
    );

    return {
      totalTrades: trades.length,
      totalVolume,
      totalVolumeUsd: totalVolume.mul(SOL_PRICE_USD),
      winningTrades: trades.filter((t) => t.status === "CONFIRMED").length,
      losingTrades: trades.filter((t) => t.status === "FAILED").length,
      pendingTrades: trades.filter((t) => t.status === "PENDING").length,
    };
  }

  async getMasterTradeHistory(
    masterWallet: string,
    limit = 50,
    offset = 0,
  ) {
    const masterVault = await prisma.masterExecutionVault.findUnique({
      where: { masterWallet },
      select: { id: true },
    });

    if (!masterVault) return [];

    return prisma.trade.findMany({
      where: { masterExecutionVaultId: masterVault.id, vaultType: VaultType.MASTER },
      orderBy: { executedAt: "desc" },
      take: limit,
      skip: offset,
      include: {
        copiedTrades: {
          include: {
            copierVault: {
              include: {
                copier: { select: { displayName: true, avatar: true, walletAddress: true } },
              },
            },
          },
        },
      },
    });
  }

  async getCopierTradeHistory(
    copierWallet: string,
    limit = 50,
    offset = 0,
  ) {
    const copierVaults = await prisma.copierVault.findMany({
      where: { copierWallet },
      select: { id: true },
    });

    if (copierVaults.length === 0) return [];

    const copierVaultIds = copierVaults.map((v) => v.id);

    return prisma.trade.findMany({
      where: { copierVaultId: { in: copierVaultIds }, vaultType: VaultType.COPIER },
      orderBy: { executedAt: "desc" },
      take: limit,
      skip: offset,
      include: {
        masterExecutionVault: {
          select: {
            vaultPda: true,
            masterWallet: true,
            user: { select: { displayName: true, avatar: true, walletAddress: true } },
          },
        },
      },
    });
  }

  async recordMirrorTrade(params: {
    signature: string;
    copierVaultId: string;
    masterTradeSignature: string;
    tokenIn: string;
    tokenOut: string;
    amountInRaw: bigint;
    amountOutRaw: bigint;
    amountInDecimal: number;
    amountOutDecimal: number;
    vaultPda: string;
    masterExecutionVaultId?: string;
  }) {
    const { masterTradeSignature, ...rest } = params;

    const masterTrade = await prisma.trade.findFirst({
      where: { signature: masterTradeSignature, vaultType: VaultType.MASTER },
      select: { id: true },
    });

    return prisma.trade.create({
      data: {
        ...rest,
        vaultType: VaultType.COPIER,
        slippage: new Decimal(0),
        status: TradeStatus.CONFIRMED,
        masterTradeId: masterTrade?.id,
        masterExecutionVaultId: masterTrade?.masterExecutionVaultId,
      },
    });
  }

  async updateTradeStatus(signature: string, status: TradeStatus, errorMessage?: string) {
    return prisma.trade.update({
      where: { signature },
      data: {
        status,
        errorMessage,
        confirmedAt: status === TradeStatus.CONFIRMED ? new Date() : undefined,
      },
    });
  }

  async getTradeCountByVault(vaultPda: string): Promise<number> {
    return prisma.trade.count({ where: { vaultPda } });
  }

  async getCopierCountForMaster(masterVaultPda: string): Promise<number> {
    return prisma.copierVault.count({
      where: { masterExecutionVaultPda: masterVaultPda, isPaused: false },
    });
  }
}

export const tradeService = new TradeService();
