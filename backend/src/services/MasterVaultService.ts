// backend/src/services/MasterVaultServices
import { PublicKey } from "@solana/web3.js";
import { masterVaultRepository } from "./repository/MasterVaultRepository";
import { prisma } from "../database/client";
import solanaService from "./SolanaService";
import logger from "../config/logger";
import {
  MasterExecutionVaultUpdateInput,
  MasterExecutionVaultCreateInput
} from "../generated/prisma/models";

const log = logger.child({ module: "MasterVaultService" });

/**
 * MasterVaultService manages the lifecycle and synchronization of
 * master execution vaults.
 * It bridges on-chain vault state with the database and exposes helper
 * methods for querying and statistics updates.
 */
class MasterVaultService {
  /**
   * Fetches the on-chain state of a master vault and updates the local database.
   * It keeps a single master vault record aligned with its current 
   * on-chain representation or marks it inactive if missing.
   *
   * @param vaultPda The Program Derived Address of the master vault.
   * @returns The updated master vault from the database.
   */
  public async syncMasterVaultFromChain(vaultPda: string) {
    log.info("Syncing master vault from chain...", { vaultPda });
    try {
      const onChainData = await solanaService.getVaultAccount(vaultPda);
      if (!onChainData || onChainData.type !== "MASTER") {
        log.warn("Vault not found on-chain or is not a Master Vault. Marking as inactive for now.", { vaultPda });
        return masterVaultRepository.updateMasterVault(vaultPda, { isActive: false });
      }

      const createData: MasterExecutionVaultCreateInput = {
        vaultPda: vaultPda,
        // masterWallet is part of the user relation, don't specify directly in create
        
        programId: solanaService.getProgramId().toString(),
        bump: onChainData.bump,
        successFeeBps: 2000, // Default value for creation
        volumeFeeBps: 50,   // Default value for creation
        user: {
          connect: { walletAddress: (onChainData as any).master_wallet.toString() } },
      };

      const updateData: MasterExecutionVaultUpdateInput = {
        programId: solanaService.getProgramId().toString(),
        bump: onChainData.bump,
        // masterWallet is unique, typically not updated directly 
        // in upsert's update clause if part of 'where' or relationship
        // If other on-chain data needs to update, add them here.
      };

      const updatedVault = await prisma.masterExecutionVault.upsert({
        where: { vaultPda },
        create: createData,
        update: updateData,
      });

      log.info("Successfully synced master vault.", { vaultPda });
      return updatedVault;
    } catch (error) {
      log.error("Error syncing master vault from chain.", { err: error, vaultPda });
      throw error;
    }
  }

  /**
   * Create or update Master Execution Vault for a master trader.
   * It derives the vault PDA, ensures the owning user exists, and
   * upserts the corresponding vault record.
   */
  async createOrUpdateMasterVault(
    masterWallet: string,
    programId: string = process.env.PROGRAM_ID || ""
  ) {
    log.info("Creating/updating Master Execution Vault", { masterWallet });

    const masterPubkey = new PublicKey(masterWallet);
    const [vaultPda, bump] = this.deriveMasterVaultPDA(masterPubkey, programId);
    await this.ensureUserExists(masterWallet);

    const createInput: MasterExecutionVaultCreateInput = {
      // masterWallet is part of the user relation, don't specify directly in create
      vaultPda: vaultPda.toString(),
      programId,
      bump,
      successFeeBps: 2000,
      volumeFeeBps: 50,
      user: { connect: { walletAddress: masterWallet } },
    };

    const updateInput: MasterExecutionVaultUpdateInput = {
      bump, // only update mutable fields
      updatedAt: new Date(),
    };

    const masterVault = await prisma.masterExecutionVault.upsert({
      where: { masterWallet },
      update: updateInput,
      create: createInput,
      include: {
        user: {
          select: { id: true, walletAddress: true, displayName: true, isMaster: true },
        },
      },
    });

    log.info("Master Execution Vault created/updated", { vaultPda: masterVault.vaultPda });
    return masterVault;
  }

  /**
   * Get a master vault associated with a specific master wallet.
   * This is a convenience helper around the master vault 
   * repository for wallet-based lookup.
   */
  async getMasterVaultByWallet(masterWallet: string) {
    return masterVaultRepository.findMasterVaultByWallet(masterWallet);
  }

  /**
   * Get a master vault by its vault PDA.
   * This wraps the repository lookup for callers that work directly 
   * with PDAs.
   */
  async getMasterVaultByPDA(vaultPda: string) {
    return masterVaultRepository.findMasterVaultByPda(vaultPda);
  }

  /**
   * Get all active master vaults enriched with user and copier count 
   * information. This is typically used to power leaderboards or 
   * discovery views ordered by total trading volume.
   */
  async getAllActiveMasterVaults() {
    return prisma.masterExecutionVault.findMany({
      where: { isActive: true },
      include: {
        user: {
          select: { walletAddress: true, displayName: true, avatar: true, isVerified: true },
        },
        _count: { select: { copierVaults: true } },
      },
      orderBy: { totalVolume: 'desc' },
    });
  }

  /**
   * Incrementally update trading statistics for a master vault.
   * It tracks cumulative volume, fees, trade count, and the timestamp 
   * of the most recent trade.
   */
  async updateMasterVaultStats(
    masterVaultPda: string,
    tradeVolume: number,
    feeAmount: number
  ) {
    return masterVaultRepository.updateMasterVault(masterVaultPda, {
      totalVolume: { increment: tradeVolume },
      totalFeesEarned: { increment: feeAmount },
      totalTrades: { increment: 1 },
      lastTradeAt: new Date(),
    });
  }

  /**
   * Derive the PDA for a master execution vault given a master wallet 
   * and program id. It uses a deterministic seed so the same inputs
   * always produce the same vault address.
   */
  private deriveMasterVaultPDA(
    masterPubkey: PublicKey,
    programId: string
  ): [PublicKey, number] {
    const programPubkey = new PublicKey(programId);
    return PublicKey.findProgramAddressSync(
      [Buffer.from("master_vault"), masterPubkey.toBuffer()],
      programPubkey
    );
  }

  /**
   * Ensure there is a user record for the given wallet address.
   * It creates a minimal user with a generated display name when none is found.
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

export const masterVaultService = new MasterVaultService();

