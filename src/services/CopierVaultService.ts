// backend/src/services/CoperVaultServices

import { PublicKey } from "@solana/web3.js";
import { Decimal } from "@zephyr/db"; // Use the re-exported Decimal
import { BN } from "@coral-xyz/anchor"; // Import BN

import type { CopierVaultUpdateInput, CopierVaultCreateInput } from "@zephyr/db";
import { prisma } from "@zephyr/db";

import { copierVaultRepository } from "./repository/CopierVaultRepository";
import { masterVaultService } from "./MasterVaultService";

import { solanaService } from "@zephyr/core";
import { logger } from "@zephyr/core";

import { NotFoundError, BadRequestError } from "@zephyr/core";

// Define expected structure from on-chain data (after IDL regeneration)
interface CopierVaultAccount {
  copier: PublicKey;
  masterVault: PublicKey; // This is actually the masterVault PDA
  balance: BN; // Anchor's BigNumber for u64
  totalDeposited: BN;
  riskParams: {
    maxLossPct: number;
    maxTradeSizePct: number;
    maxDrawdownPct: number;
  };
  stats: {
    peakBalance: BN;
    totalTrades: number;
    winningTrades: number;
    feesOwed: BN;
    copyCount: number;
    allocationPercentage: number;
  };
  isPaused: boolean;
  createdAt: BN;
  bump: number;
  lastSyncedPositionId: BN; // New
  takeProfitTriggerBps: number; // New
  takeProfitSellBps: number; // New
  copyActive: boolean; // New
  allowReentryAfterFullExit: boolean; // New
  totalRealizedProfit: BN; // New
  highWaterMark: BN; // New
  dailyLossLimitBps: number; // Week 7
  stopLossTriggerBps: number; // Week 7
  stopLossSellBps: number; // Week 7
  stopLossTriggered: boolean; // Week 7
  dailyLossStartBalance: BN; // Week 7
  lastDayReset: BN; // Week 7
}

const log = logger.child({ module: "CopierVaultService" });

/**
 * CopierVaultService manages copier vault lifecycles and synchronizes them
 * with on-chain state. It coordinates creation, lookup, statistics updates,
 * and user linkage for copier vaults.
 */
class CopierVaultService {
  /**
   * Fetches the on-chain state of a copier vault and updates the local database.
   * It keeps a copier vault record aligned with its on-chain account or
   * deactivates it when missing.
   */
  public async syncCopierVault(
    copierWallet: string,
    vaultPda: string,
    masterVaultPda: string,
  ) {
    const existing = await copierVaultRepository.findCopierVaultByPda(vaultPda);
    if (existing) {
      return existing;
    }

    const masterVault = await masterVaultService.getMasterVaultByPDA(masterVaultPda);
    if (!masterVault) {
      throw new NotFoundError("Master vault not found for the given master vault PDA");
    }

    if (copierWallet === masterVault.masterWallet) {
      throw new BadRequestError("Cannot create a copier vault to follow your own master vault.");
    }

    await this.ensureUserExists(copierWallet);

    const derivedPda = solanaService.getVaultPDA(
      new PublicKey(copierWallet),
      new PublicKey(masterVault.vaultPda),
    );

    if (derivedPda[0].toString() !== vaultPda) {
      throw new BadRequestError("Vault PDA does not match derived address.");
    }

    return prisma.copierVault.create({
      data: {
        vaultPda: vaultPda.toString(),
        copierWallet,
        customName: null,
        masterExecutionVaultId: masterVault.id,
        masterExecutionVaultPda: masterVault.vaultPda,
        programId: masterVault.programId,
        bump: derivedPda[1],
        maxLossPct: 20,
        maxTradeSizePct: 5,
        maxDrawdownPct: 20,
        lastSyncedPositionId: BigInt(0),
        takeProfitTriggerBps: 0,
        takeProfitSellBps: 0,
        dailyLossLimitBps: 0,
        stopLossTriggerBps: 0,
        stopLossSellBps: 0,
        stopLossTriggered: false,
        dailyLossStartBalance: BigInt(0),
        lastDayReset: BigInt(0),
        copyActive: true,
        allowReentryAfterFullExit: false,
        totalRealizedProfit: BigInt(0),
        highWaterMark: BigInt(0),
        winningTrades: 0,
        feesOwed: BigInt(0),
        allocationPercentage: 100,
        totalTrades: 0,
        copyCount: 0,
        copyRatio: new Decimal(1.0),
        isPaused: false,
        balance: BigInt(0),
        totalDeposited: BigInt(0),
        peakBalance: BigInt(0),
      },
    });
  }

  public async syncCopierVaultFromChain(vaultPda: string) {
    log.info(vaultPda, "Syncing copier vault from chain...");
    let dbVault = null;
    try {
      dbVault = await copierVaultRepository.findCopierVaultByPda(vaultPda);
    } catch (err) {
      log.error(vaultPda, "Failed to fetch vault from DB:", err);
      throw new Error(`Failed to fetch vault ${vaultPda} from DB`);
    }

    let onChainData;
    try {
      onChainData = (await solanaService.getCopierVaultAccount(vaultPda)) as CopierVaultAccount;
    } catch (err) {
      const errorMsg = (err as Error).message || "";
      if (errorMsg.includes("Invalid account discriminator") || errorMsg.includes("cannot find account")) {
        if (!dbVault) {
          log.warn(vaultPda, "Vault not found on-chain and not in DB. This may be stale data.");
          return null;
        }
        log.warn(vaultPda, "Account exists at PDA but is not a CopierVault. Keeping existing status.");
        return dbVault;
      }
      log.error(vaultPda, "Unexpected error fetching on-chain vault:", err);
      throw err;
    }

    if (!onChainData) {
      if (!dbVault) {
        log.warn(vaultPda, "Vault not found on-chain and not in DB.");
        return null;
      }
      log.warn(vaultPda, "Copier vault not found on-chain. Keeping existing status.");
      return dbVault;
    }

      const masterVaultPda = onChainData.masterVault.toString();
      const masterVault = await masterVaultService.getMasterVaultByPDA(masterVaultPda);
      if (!masterVault) {
        throw new Error(`Master vault not found for master vault PDA ${masterVaultPda}`);
      }

      const updatePayload: CopierVaultUpdateInput = {
        programId: solanaService.getProgramId().toString(),
        bump: onChainData.bump,
        balance: BigInt(onChainData.balance),
        peakBalance: BigInt(onChainData.stats.peakBalance),
        totalDeposited: BigInt(onChainData.totalDeposited),
        maxLossPct: onChainData.riskParams.maxLossPct,
        maxTradeSizePct: onChainData.riskParams.maxTradeSizePct,
        maxDrawdownPct: onChainData.riskParams.maxDrawdownPct,
        winningTrades: onChainData.stats.winningTrades,
        feesOwed: BigInt(onChainData.stats.feesOwed),
        allocationPercentage: onChainData.stats.allocationPercentage,
        totalTrades: onChainData.stats.totalTrades,
        copyCount: onChainData.stats.copyCount,
        isPaused: onChainData.isPaused,
        lastSyncedPositionId: BigInt(onChainData.lastSyncedPositionId),
        takeProfitTriggerBps: onChainData.takeProfitTriggerBps,
        takeProfitSellBps: onChainData.takeProfitSellBps,
        copyActive: onChainData.copyActive,
        allowReentryAfterFullExit: onChainData.allowReentryAfterFullExit,
        totalRealizedProfit: BigInt(onChainData.totalRealizedProfit),
        highWaterMark: BigInt(onChainData.highWaterMark),
        dailyLossLimitBps: onChainData.dailyLossLimitBps,
        stopLossTriggerBps: onChainData.stopLossTriggerBps,
        stopLossSellBps: onChainData.stopLossSellBps,
        stopLossTriggered: onChainData.stopLossTriggered,
        dailyLossStartBalance: BigInt(onChainData.dailyLossStartBalance),
        lastDayReset: BigInt(onChainData.lastDayReset),
      };

      const createPayload: CopierVaultCreateInput = {
        vaultPda: vaultPda,
        copier: { connect: { walletAddress: onChainData.copier.toString() } },
        masterExecutionVault: { connect: { id: masterVault.id } },
        masterExecutionVaultPda: onChainData.masterVault.toString(),
        programId: solanaService.getProgramId().toString(),
        bump: onChainData.bump,
        balance: BigInt(onChainData.balance),
        peakBalance: BigInt(onChainData.stats.peakBalance),
        totalDeposited: BigInt(onChainData.totalDeposited),
        maxLossPct: onChainData.riskParams.maxLossPct,
        maxTradeSizePct: onChainData.riskParams.maxTradeSizePct,
        maxDrawdownPct: onChainData.riskParams.maxDrawdownPct,
        winningTrades: onChainData.stats.winningTrades,
        feesOwed: BigInt(onChainData.stats.feesOwed),
        allocationPercentage: onChainData.stats.allocationPercentage,
        totalTrades: onChainData.stats.totalTrades,
        copyCount: onChainData.stats.copyCount,
        isPaused: onChainData.isPaused,
        lastSyncedPositionId: BigInt(onChainData.lastSyncedPositionId),
        takeProfitTriggerBps: onChainData.takeProfitTriggerBps,
        takeProfitSellBps: onChainData.takeProfitSellBps,
        copyActive: onChainData.copyActive,
        allowReentryAfterFullExit: onChainData.allowReentryAfterFullExit,
        totalRealizedProfit: BigInt(onChainData.totalRealizedProfit),
        highWaterMark: BigInt(onChainData.highWaterMark),
        dailyLossLimitBps: onChainData.dailyLossLimitBps,
        stopLossTriggerBps: onChainData.stopLossTriggerBps,
        stopLossSellBps: onChainData.stopLossSellBps,
        stopLossTriggered: onChainData.stopLossTriggered,
        dailyLossStartBalance: BigInt(onChainData.dailyLossStartBalance),
        lastDayReset: BigInt(onChainData.lastDayReset),
        copyRatio: new Decimal(1.0), // Default value for copyRatio
      };

      const updatedVault = await prisma.copierVault.upsert({
        where: { vaultPda },
        create: createPayload,
        update: updatePayload,
      });

      log.info(vaultPda, "Successfully synced copier vault.");
      return updatedVault;
  }

  /**
   * Create Copier Vault linked to a Master Execution Vault.
   * It validates the master/copier relationship, derives the PDA,
   * and persists a new pending copier vault.
   */
  async createCopierVault(
    copierWallet: string,
    masterWallet: string,
    riskParams: { maxLossPct: number; maxTradeSizePct: number; maxDrawdownPct: number },
    customName?: string,
  ) {
    log.info(copierWallet, masterWallet, "Creating Copier Vault");
    const masterVault = await masterVaultService.getMasterVaultByWallet(masterWallet);
    if (!masterVault) {
      throw new NotFoundError("Master trader vault not found.");
    }

    // Prevent a master from copying their own vault
    if (copierWallet === masterWallet) {
      throw new BadRequestError("Cannot create a copier vault to follow your own master vault.");
    }

    const copierPubkey = new PublicKey(copierWallet);
    const masterVaultPubkey = new PublicKey(masterVault.vaultPda);
    const [vaultPda, bump] = solanaService.getVaultPDA(copierPubkey, masterVaultPubkey);

    await this.ensureUserExists(copierWallet);

    const existing = await copierVaultRepository.findCopierVaultByPda(vaultPda.toString());
    if (existing) {
      throw new BadRequestError("Copier vault already exists for this master-copier pair.");
    }

    return prisma.copierVault.create({
      data: {
        vaultPda: vaultPda.toString(),
        copierWallet,
        customName,
        masterExecutionVaultId: masterVault.id,
        masterExecutionVaultPda: masterVault.vaultPda,
        programId: masterVault.programId,
        bump,
        maxLossPct: riskParams.maxLossPct,
        maxTradeSizePct: riskParams.maxTradeSizePct,
        maxDrawdownPct: riskParams.maxDrawdownPct,
        // New fields with default values
        lastSyncedPositionId: BigInt(0),
        takeProfitTriggerBps: 0,
        takeProfitSellBps: 0,
        dailyLossLimitBps: 0,
        stopLossTriggerBps: 0,
        stopLossSellBps: 0,
        stopLossTriggered: false,
        dailyLossStartBalance: BigInt(0),
        lastDayReset: BigInt(0),
        copyActive: true,
        allowReentryAfterFullExit: false,
        totalRealizedProfit: BigInt(0),
        highWaterMark: BigInt(0),
        winningTrades: 0,
        feesOwed: BigInt(0),
        allocationPercentage: 100,
        totalTrades: 0,
        copyCount: 0,
        copyRatio: new Decimal(1.0),
        isPaused: false,
        balance: BigInt(0),
        totalDeposited: BigInt(0),
        peakBalance: BigInt(0),
      },
    });
  }

  /**
   * Get a copier vault using its vault PDA.
   * This is a simple repository-backed lookup by on-chain identifier.
   */
  async getCopierVaultByPDA(vaultPda: string) {
    return copierVaultRepository.findCopierVaultByPda(vaultPda);
  }

  /**
   * Get all copier vaults that follow a given master wallet.
   * It resolves the master vault first and then returns all linked copier vaults.
   */
  async getCopierVaultsForMaster(masterWallet: string) {
    const masterVault = await masterVaultService.getMasterVaultByWallet(masterWallet);
    if (!masterVault) {
      throw new NotFoundError("Master Execution Vault not found");
    }
    return copierVaultRepository.findCopierVaultsByMasterVault(masterVault.id);
  }

  /**
   * Get all active (not paused) copier vaults that follow a given master wallet.
   * Required for the on-chain atomic fan-out path in call_trade.
   */
  async getActiveCopierVaultsForMaster(masterWallet: string) {
    const masterVault = await masterVaultService.getMasterVaultByWallet(masterWallet);
    if (!masterVault) {
      throw new NotFoundError("Master Execution Vault not found");
    }
    return copierVaultRepository.findActiveCopierVaultsByMasterVault(masterVault.id);
  }

  /**
   * Get all copier vaults owned by a specific copier wallet.
   * This is useful for displaying or managing all strategies a copier is following.
   */
  async getCopierVaultsForCopier(copierWallet: string) {
    return copierVaultRepository.findCopierVaultsByCopierWallet(copierWallet);
  }

  /**
   * Update aggregated statistics for a copier vault after a trade.
   * It adjusts PnL, trade counts, win rate, and last trade time based
   * on the latest trade outcome.
   */
  async updateCopierVaultStats(
    copierVaultPda: string,
    realizedProfit: number,
    isWinningTrade: boolean,
  ) {
    return copierVaultRepository.updateCopierVault(copierVaultPda, {
      totalRealizedProfit: { increment: BigInt(realizedProfit) },
      totalTrades: { increment: 1 },
      winningTrades: { increment: isWinningTrade ? 1 : 0 },
      updatedAt: new Date(), // Use updatedAt instead of lastTradeAt
    });
  }

  /**
   * Update risk parameters for a copier vault.
   * This is typically called after the on-chain instruction has been confirmed.
   */
  async updateRiskParams(
    vaultPda: string,
    params: {
      maxLossPct?: number;
      maxTradeSizePct?: number;
      maxDrawdownPct?: number;
      stopLossTriggerBps?: number;
      stopLossSellBps?: number;
      dailyLossLimitBps?: number;
    },
  ) {
    const updateData: any = {};
    if (params.maxLossPct !== undefined) updateData.maxLossPct = params.maxLossPct;
    if (params.maxTradeSizePct !== undefined) updateData.maxTradeSizePct = params.maxTradeSizePct;
    if (params.maxDrawdownPct !== undefined) updateData.maxDrawdownPct = params.maxDrawdownPct;
    if (params.stopLossTriggerBps !== undefined)
      updateData.stopLossTriggerBps = params.stopLossTriggerBps;
    if (params.stopLossSellBps !== undefined) updateData.stopLossSellBps = params.stopLossSellBps;
    if (params.dailyLossLimitBps !== undefined)
      updateData.dailyLossLimitBps = params.dailyLossLimitBps;

    const updated = await copierVaultRepository.updateCopierVault(vaultPda, updateData);
    // After updating DB, sync from chain to be sure
    await this.syncCopierVaultFromChain(vaultPda);
    return updated;
  }

  /**
   * Ensure there is a user record for the copier wallet.
   * It creates a simple user profile when one does not exist yet.
   */
  private async ensureUserExists(walletAddress: string) {
    const user = await prisma.user.findUnique({ where: { walletAddress } });
    if (!user) {
      await prisma.user.create({
        data: { walletAddress, displayName: `User_${walletAddress.slice(0, 5)}` },
      });
    }
  }
}

export const copierVaultService = new CopierVaultService();
