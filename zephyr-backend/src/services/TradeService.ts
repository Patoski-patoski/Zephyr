// backend/src/services/TradeService.ts

import { prisma, TradeStatus, VaultType } from "@zephyr/db";
import { logger } from "@zephyr/core";
import { Decimal } from "@prisma/client/runtime/client";
import { cachingService } from "./RedisCachingService";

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
            takeProfitTriggerBps: true,
            takeProfitSellBps: true,
            stopLossTriggerBps: true,
            stopLossSellBps: true,
            stopLossTriggered: true,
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
            takeProfitTriggerBps: true,
            takeProfitSellBps: true,
            stopLossTriggerBps: true,
            stopLossSellBps: true,
            stopLossTriggered: true,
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
            takeProfitTriggerBps: true,
            takeProfitSellBps: true,
            stopLossTriggerBps: true,
            stopLossSellBps: true,
            stopLossTriggered: true,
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
      orderBy: [{ amountOutDecimal: "desc" }, { executedAt: "desc" }],
      take: limit,
      include: {
        masterExecutionVault: {
          select: {
            masterWallet: true,
            vaultPda: true,
            currentTier: true,
            takeProfitTriggerBps: true,
            takeProfitSellBps: true,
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
              takeProfitTriggerBps: true,
              takeProfitSellBps: true,
              user: { select: { displayName: true, avatar: true } },
            },
          },
        },
      });
    }

    return trades;
  }

  async getFirstCallers(limit = 10, days = 7) {
    try {
      const MasterType = VaultType.MASTER;
      const ConfirmedStatus = TradeStatus.CONFIRMED;
      const timeWindow = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      const allTrades = await prisma.trade.findMany({
        where: {
          vaultType: MasterType,
          status: ConfirmedStatus,
          tradeType: "BUY",
          executedAt: { gte: timeWindow },
        },
        include: {
          masterExecutionVault: {
            include: { user: true },
          },
        },
        orderBy: { executedAt: "asc" },
      });

      const firstCallerMap = new Map<string, (typeof allTrades)[0]>();
      for (const trade of allTrades) {
        if (!firstCallerMap.has(trade.tokenOut)) {
          firstCallerMap.set(trade.tokenOut, trade);
        }
      }

      const candidates = Array.from(firstCallerMap.values());

      const uniqueMints = [...new Set(candidates.map((t) => t.tokenOut))];
      const priceMap = await this.fetchJupiterPrices(uniqueMints);

      // Also fetch SOL price so we can convert SOL-denominated entry prices to USD
      const solPriceMap = await this.fetchJupiterPrices([
        "So11111111111111111111111111111111111111112",
      ]);
      const solUsdPrice = solPriceMap.get("So11111111111111111111111111111111111111112") ?? null;

      const firstCallersWithROI = candidates.map((trade) => {
        const amountIn = trade.amountInDecimal.toNumber();
        const amountOut = trade.amountOutDecimal.toNumber();
        const entryPriceSOL = amountOut > 0 ? amountIn / amountOut : 0;
        const currentPriceUSD = priceMap.get(trade.tokenOut) ?? null;

        // Convert SOL-denominated entry price to USD for comparison
        const entryPriceUSD = solUsdPrice !== null ? entryPriceSOL * solUsdPrice : null;
        const priceAvailable =
          currentPriceUSD !== null && entryPriceUSD !== null && entryPriceUSD > 0;

        const multiple = priceAvailable ? currentPriceUSD / entryPriceUSD : null;
        const roi = multiple !== null ? (multiple - 1) * 100 : null;

        return {
          id: trade.id,
          vaultPda: trade.vaultPda,
          signature: trade.signature,
          tokenIn: trade.tokenIn,
          tokenOut: trade.tokenOut,
          tokenOutSymbol: trade.tokenOutSymbol,
          amountInDecimal: trade.amountInDecimal.toString(),
          amountOutDecimal: trade.amountOutDecimal.toString(),
          entryPrice: entryPriceSOL,
          currentPrice: currentPriceUSD,
          multiple,
          roi,
          priceAvailable,
          executedAt: trade.executedAt,
          isFirstCaller: true,
          masterExecutionVault: {
            masterWallet: trade.masterExecutionVault?.masterWallet || "",
            vaultPda: trade.masterExecutionVault?.vaultPda || "",
            currentTier: trade.masterExecutionVault?.currentTier || 1,
            user: {
              displayName: trade.masterExecutionVault?.user?.displayName || null,
              avatar: trade.masterExecutionVault?.user?.avatar || null,
            },
          },
        };
      });

      return firstCallersWithROI
        .sort((a, b) => (b.roi ?? -Infinity) - (a.roi ?? -Infinity))
        .slice(0, limit);
    } catch (error) {
      log.error("Error in getFirstCallers", { error: error.message, stack: error.stack });
      throw error;
    }
  }

  private async fetchJupiterPrices(mints: string[]): Promise<Map<string, number>> {
    const priceMap = new Map<string, number>();
    if (mints.length === 0) return priceMap;

    // The old /price/v2 batch endpoint is deprecated (returns 404).
    // Use the tokens search API which returns usdPrice per token.
    const results = await Promise.allSettled(
      mints.map(async (mint) => {
        const res = await fetch(`https://api.jup.ag/tokens/v2/search?query=${mint}&limit=1`);
        if (!res.ok) return { mint, price: null };
        const data = (await res.json()) as Array<{ id?: string; usdPrice?: number }>;
        // Only use the result if the returned token matches the exact mint
        if (data?.[0]?.id === mint && data[0].usdPrice) {
          return { mint, price: data[0].usdPrice };
        }
        return { mint, price: null };
      }),
    );

    for (const result of results) {
      if (result.status === "fulfilled" && result.value.price !== null) {
        priceMap.set(result.value.mint, result.value.price);
      }
    }

    const missingMints = mints.filter((m) => !priceMap.has(m));
    if (missingMints.length > 0) {
      log.warn("Could not fetch prices for mints", { missingMints });
    }

    return priceMap;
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
            takeProfitTriggerBps: true,
            takeProfitSellBps: true,
            stopLossTriggerBps: true,
            stopLossSellBps: true,
            stopLossTriggered: true,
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
            takeProfitTriggerBps: true,
            takeProfitSellBps: true,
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
    const totalVolume = trades.reduce((sum, t) => sum.add(t.amountInDecimal), new Decimal(0));

    return {
      totalTrades: trades.length,
      totalVolume,
      totalVolumeUsd: totalVolume.mul(SOL_PRICE_USD),
      winningTrades: trades.filter((t) => t.status === "CONFIRMED").length,
      losingTrades: trades.filter((t) => t.status === "FAILED").length,
      pendingTrades: trades.filter((t) => t.status === "PENDING").length,
    };
  }

  async getMasterTradeHistory(masterWallet: string, limit = 50, offset = 0) {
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
        masterExecutionVault: {
          select: {
            vaultPda: true,
            masterWallet: true,
            takeProfitTriggerBps: true,
            takeProfitSellBps: true,
          },
        },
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

  async getCopierTradeHistory(copierWallet: string, limit = 50, offset = 0) {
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
            takeProfitTriggerBps: true,
            takeProfitSellBps: true,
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

    return prisma.trade
      .create({
        data: {
          ...rest,
          vaultType: VaultType.COPIER,
          slippage: new Decimal(0),
          status: TradeStatus.CONFIRMED,
          masterTradeId: masterTrade?.id,
          masterExecutionVaultId: masterTrade?.masterExecutionVaultId,
        },
      })
      .then(async (trade) => {
        await cachingService.invalidateTrades();
        return trade;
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
