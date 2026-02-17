// backend/src/services/CoperVaultServices

import { PublicKey } from "@solana/web3.js";
import { Decimal } from "@prisma/client/runtime/client"; // Import Decimal
import { BN } from "@coral-xyz/anchor"; // Import BN

import {
  CopierVaultUpdateInput,
  CopierVaultCreateInput,
} from "../generated/prisma/models";
import { prisma } from "../database/client";
import { VaultStatus } from "../generated/prisma/enums"; // Add this import

import { copierVaultRepository } from "./repository/CopierVaultRepository";
import { masterVaultService } from "./MasterVaultService";

import solanaService from "./SolanaService";
import logger from "../config/logger";
import { NotFoundError, BadRequestError } from "../utils/errors/ApiError";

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
  public async syncCopierVaultFromChain(vaultPda: string) {
    log.info(vaultPda, "Syncing copier vault from chain...");
    try {
      const onChainData = await solanaService.getCopierVaultAccount(vaultPda) as CopierVaultAccount;
      if (!onChainData) {
        log.warn(vaultPda, "Copier vault not found on-chain. Marking as inactive.");
        return copierVaultRepository.updateCopierVault(vaultPda, { isPaused: true });
      }

      const masterWallet = onChainData.masterVault.toString();
      const masterVault = await masterVaultService.getMasterVaultByWallet(masterWallet);
      if (!masterVault) {
        throw new Error(`Master vault not found for master wallet ${masterWallet}`);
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
        copyRatio: new Decimal(1.0), // Default value for copyRatio
      };

      const updatedVault = await prisma.copierVault.upsert({
        where: { vaultPda },
        create: createPayload,
        update: updatePayload,
      });

      log.info(vaultPda, "Successfully synced copier vault.");
      return updatedVault;
    } catch (error) {
      log.error(error, vaultPda, "Error syncing copier vault from chain.");
      throw error;
    }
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
    customName?: string
  ) {
    log.info(copierWallet, masterWallet, "Creating Copier Vault");
    let masterVault = await masterVaultService.getMasterVaultByWallet(masterWallet);
    if (!masterVault) {
        throw new NotFoundError("Master trader vault not found.");
    }

    // Prevent a master from copying their own vault
    if (copierWallet === masterWallet) {
        throw new BadRequestError("Cannot create a copier vault to follow your own master vault.");
    }

    const copierPubkey = new PublicKey(copierWallet);
    const masterPubkey = new PublicKey(masterWallet);
    const [vaultPda, bump] = solanaService.getVaultPDA(copierPubkey, masterPubkey);
    
    await this.ensureUserExists(copierWallet);

    const existing = await copierVaultRepository.findCopierVaultByPda(vaultPda.toString());
    if (existing) {
      throw new BadRequestError("Copier vault already exists for this master-copier pair.");
    }

    return prisma.copierVault.create({
      data: {
        vaultPda: vaultPda.toString(),
        copierWallet,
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
  async updateCopierVaultStats(copierVaultPda: string, realizedProfit: number, isWinningTrade: boolean) {
    return copierVaultRepository.updateCopierVault(copierVaultPda, {
      totalRealizedProfit: { increment: BigInt(realizedProfit) },
      totalTrades: { increment: 1 },
      winningTrades: { increment: isWinningTrade ? 1 : 0 },
      updatedAt: new Date(), // Use updatedAt instead of lastTradeAt
    });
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
