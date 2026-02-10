// backend/src/services/CoperVaultServices

import { PublicKey } from "@solana/web3.js";

import {
  CopierVaultUpdateInput,
  CopierVaultCreateInput
} from "../generated/prisma/models";
import { prisma } from "../database/client";
import { VaultStatus } from "../generated/prisma/enums"; // Add this import

import { copierVaultRepository } from "./repository/CopierVaultRepository";
import { masterVaultService } from "./MasterVaultService";

import solanaService from "./SolanaService";
import logger from "../config/logger";
import { NotFoundError, BadRequestError } from "../utils/errors/ApiError";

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
      const onChainData = await solanaService.getCopierVaultAccount(vaultPda);
      if (!onChainData) {
        log.warn(vaultPda, "Copier vault not found on-chain. Marking as inactive.");
        return copierVaultRepository.updateCopierVault(vaultPda, { isActive: false });
      }

      const masterWallet = onChainData.master_vault.toString();
      const masterVault = await masterVaultService.getMasterVaultByWallet(masterWallet);
      if (!masterVault) {
        throw new Error(`Master vault not found for master wallet ${masterWallet}`);
      }

      const updatePayload: CopierVaultUpdateInput = {
        programId: solanaService.getProgramId().toString(),
        bump: onChainData.bump,
        balance: BigInt(onChainData.balance),
      };

      const createPayload: CopierVaultCreateInput = {
        vaultPda: vaultPda,
        copier: { connect: { walletAddress: onChainData.copier.toString() } },
        masterExecutionVault: { connect: { id: masterVault.id } },
        masterExecutionVaultPda: onChainData.master_vault.toString(),
        programId: solanaService.getProgramId().toString(),
        bump: onChainData.bump,
        balance: BigInt(onChainData.balance),
        maxLossPct: onChainData.risk_params.maxLossPct,
        maxTradeSizePct: onChainData.risk_params.maxTradeSizePct,
        maxDrawdownPct: onChainData.risk_params.maxDrawdownPct,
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
        customName: customName || `Vault ${vaultPda.toString().slice(0, 8)}`,
        ...riskParams,
        status: VaultStatus.PENDING,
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
  async updateCopierVaultStats(copierVaultPda: string, pnl: number, isWinningTrade: boolean) {
    const winRate = await this.calculateWinRate(copierVaultPda, isWinningTrade);
    return copierVaultRepository.updateCopierVault(copierVaultPda, {
      totalPnL: { increment: pnl },
      totalTrades: { increment: 1 },
      winRate: winRate,
      lastTradeAt: new Date(),
    });
  }

  /**
   * Calculate the updated win rate for a copier vault after a new trade.
   * It derives a new percentage based on historical trades and whether
   * the latest trade was a win.
   */
  private async calculateWinRate(copierVaultPda: string, newTradeIsWin: boolean): Promise<number> {
    const vault = await this.getCopierVaultByPDA(copierVaultPda);
    if (!vault) return 0;

    const currentWins = (vault.totalTrades * Number(vault.winRate)) / 100;
    const newWins = currentWins + (newTradeIsWin ? 1 : 0);
    const newTotalTrades = vault.totalTrades + 1;

    return (newWins / newTotalTrades) * 100;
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
