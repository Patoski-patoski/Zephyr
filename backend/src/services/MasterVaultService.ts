// backend/src/services/MasterVaultServices
import { PublicKey } from "@solana/web3.js";
import { Decimal } from "@prisma/client/runtime/client"; // Import Decimal
import { BN } from "@coral-xyz/anchor"; // Import BN
import { masterVaultRepository } from "./repository/MasterVaultRepository";
import { prisma } from "../database/client";
import solanaService from "./SolanaService";
import logger from "../config/logger";
import {
  MasterExecutionVaultUpdateInput,
  MasterExecutionVaultCreateInput
} from "../generated/prisma/models";

// Define expected structure from on-chain data (after IDL regeneration)
interface MasterExecutionVaultAccount {
  masterWallet: PublicKey;
  totalDeposits: BN;
  successFeePercent: number; // u16
  volumeFeePercent: number;  // u16
  totalVolume: BN;
  totalFeesEarned: BN;
  totalTrades: number;
  isPaused: boolean;
  createdAt: BN;
  bump: number;
  positionCounter: BN; // New
  totalRealizedProfit: BN; // New
  takeProfitTriggerBps: number; // New
  takeProfitSellBps: number; // New
  highWaterMark: BN; // New
}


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
      const onChainVaultResponse = await solanaService.getVaultAccount(vaultPda);
      if (!onChainVaultResponse) {
        log.warn("Vault not found on-chain. Marking as inactive for now.", { vaultPda });
        return masterVaultRepository.updateMasterVault(vaultPda, { isPaused: true });
      }

      if (onChainVaultResponse.type !== "MASTER") {
        log.warn("Vault is not a Master Vault. Marking as inactive for now.", { vaultPda });
        return masterVaultRepository.updateMasterVault(vaultPda, { isPaused: true });
      }
      
      // Now we know it's a Master type with the 'type' property
      // We need to extract the actual account data from the response before casting to MasterExecutionVaultAccount
      const { type, ...masterAccountData } = onChainVaultResponse;
      const onChainData = masterAccountData as MasterExecutionVaultAccount;

      const createData: MasterExecutionVaultCreateInput = {
        vaultPda: vaultPda,
        programId: solanaService.getProgramId().toString(),
        bump: onChainData.bump,
        successFeeBps: onChainData.successFeePercent,
        volumeFeeBps: onChainData.volumeFeePercent,
        positionCounter: BigInt(onChainData.positionCounter),
        totalRealizedProfit: BigInt(onChainData.totalRealizedProfit),
        takeProfitTriggerBps: onChainData.takeProfitTriggerBps,
        takeProfitSellBps: onChainData.takeProfitSellBps,
        highWaterMark: BigInt(onChainData.highWaterMark),
        user: {
          connect: { walletAddress: (onChainData as any).masterWallet.toString() } },
      };

      const updateData: MasterExecutionVaultUpdateInput = {
        programId: solanaService.getProgramId().toString(),
        bump: onChainData.bump,
        successFeeBps: onChainData.successFeePercent,
        volumeFeeBps: onChainData.volumeFeePercent,
        positionCounter: BigInt(onChainData.positionCounter),
        totalRealizedProfit: BigInt(onChainData.totalRealizedProfit),
        takeProfitTriggerBps: onChainData.takeProfitTriggerBps,
        takeProfitSellBps: onChainData.takeProfitSellBps,
        highWaterMark: BigInt(onChainData.highWaterMark),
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
      positionCounter: BigInt(0),
      totalRealizedProfit: BigInt(0),
      takeProfitTriggerBps: 0,
      takeProfitSellBps: 0,
      highWaterMark: BigInt(0),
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
      where: { isPaused: false }, // Use isPaused to indicate active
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
      totalVolume: { increment: BigInt(tradeVolume) },
      totalFeesEarned: { increment: BigInt(feeAmount) },
      totalTrades: { increment: 1 },
      updatedAt: new Date(), // Use updatedAt instead of lastTradeAt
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

