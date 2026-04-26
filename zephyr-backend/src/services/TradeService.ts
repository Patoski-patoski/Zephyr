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

  async getTopProfitableTrades(limit = 3) {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    
    // Phase 1: Get trades from master vaults
    // We order by executedAt first to ensure we show RECENT activity, 
    // and amountOutDecimal as a tie-breaker for "profitability"
    let trades = await prisma.trade.findMany({
      where: {
        vaultType: VaultType.MASTER,
        status: TradeStatus.CONFIRMED,
        executedAt: { gte: twentyFourHoursAgo },
      },
      orderBy: [
        { amountOutDecimal: "desc" },
        { executedAt: "desc" }
      ],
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
      },
    });

    // Fallback: If no trades in last 24h, get the most recent trades ever
    if (trades.length === 0) {
      trades = await prisma.trade.findMany({
        where: {
          vaultType: VaultType.MASTER,
          status: TradeStatus.CONFIRMED,
        },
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
        },
      });
    }

    return trades;
  }

  async getFirstCallers(limit = 10) {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    
    // Find the first trade (earliest executedAt) for each tokenOut within the time window
    // Raw query to get first caller per token
    const firstCallers = await prisma.$queryRaw<{
      tokenOut: string;
      id: string;
      vaultPda: string;
      signature: string;
      tokenIn: string;
      amountInDecimal: string;
      amountOutDecimal: string;
      executedAt: Date;
      masterWallet: string;
      vaultPda2: string;
      currentTier: number;
      displayName: string | null;
      avatar: string | null;
    }>`
      SELECT 
        t.token_out as "tokenOut",
        t.id,
        t.vault_pda as "vaultPda",
        t.signature,
        t.token_in as "tokenIn",
        t.amount_in_decimal as "amountInDecimal",
        t.amount_out_decimal as "amountOutDecimal",
        t.executed_at as "executedAt",
        m.master_wallet as "masterWallet",
        m.vault_pda as "vaultPda2",
        m.current_tier as "currentTier",
        u.display_name as "displayName",
        u.avatar as "avatar"
      FROM "Trade" t
      JOIN "MasterExecutionVault" m ON m.id = t.master_execution_vault_id
      LEFT JOIN "User" u ON u.id = m.user_id
      WHERE t.vault_type = 'MASTER'::"VaultType"
        AND t.status = 'CONFIRMED'::"TradeStatus"
        AND t.executed_at >= ${twentyFourHoursAgo}
        AND t.token_out = (
          SELECT t2.token_out 
          FROM "Trade" t2 
          WHERE t2.vault_type = 'MASTER'::"VaultType" 
            AND t2.status = 'CONFIRMED'::"TradeStatus"
            AND t2.executed_at >= ${twentyFourHoursAgo}
            AND t2.token_out = t.token_out
          ORDER BY t2.executed_at ASC 
          LIMIT 1
        )
      ORDER BY t.executed_at ASC
      LIMIT ${limit}
    `;

    return firstCallers.map(trade => ({
      id: trade.id,
      vaultPda: trade.vaultPda,
      signature: trade.signature,
      tokenIn: trade.tokenIn,
      tokenOut: trade.tokenOut,
      amountInDecimal: trade.amountInDecimal,
      amountOutDecimal: trade.amountOutDecimal,
      executedAt: trade.executedAt,
      isFirstCaller: true,
      masterExecutionVault: {
        masterWallet: trade.masterWallet,
        vaultPda: trade.vaultPda2,
        currentTier: trade.currentTier,
        user: {
          displayName: trade.displayName,
          avatar: trade.avatar,
        },
      },
    }));
  }

  async getRecentTrades(limit = 20) {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    return prisma.trade.findMany({
      where: {
        executedAt: { gte: sevenDaysAgo },
      },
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
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    return prisma.trade.findMany({
      where: {
        executedAt: { gte: sevenDaysAgo },
      },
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
