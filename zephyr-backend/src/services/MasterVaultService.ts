// backend/src/services/MasterVaultServices
import { PublicKey } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor"; // Import BN
import { masterVaultRepository } from "./repository/MasterVaultRepository";
import { prisma } from "@zephyr/db";
import { solanaService } from "@zephyr/core";
import { logger } from "@zephyr/core";
import { getDefaultAvatar } from "../utils/user";
import { MasterExecutionVaultUpdateInput, MasterExecutionVaultCreateInput } from "@zephyr/db";
import { getVaultTotalSolBalance } from "./VaultBalanceHelper";

// Define expected structure from on-chain data (after IDL regeneration)
interface PositionDataOnChain {
  positionId: BN;
  assetMint: PublicKey;
  state: unknown;
  entryPrice: BN;
  size: BN;
  realizedProfit: BN;
  profitTaken: boolean;
  openedAt: BN;
  lastUpdated: BN;
}

interface MasterExecutionVaultAccount {
  masterWallet: PublicKey;
  totalDeposits: BN;
  successFeePercent: number; // u16
  volumeFeePercent: number; // u16
  totalVolume: BN;
  totalFeesEarned: BN;
  totalTrades: number;
  isPaused: boolean;
  createdAt: BN;
  bump: number;
  positionCounter: BN;
  // Multi-position migration: array of 4 slots (default-init zeroed).
  activePositions: PositionDataOnChain[];
  totalRealizedProfit: BN;
  takeProfitTriggerBps: number;
  takeProfitSellBps: number;
  highWaterMark: BN;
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
      const dbVault = await masterVaultRepository.findMasterVaultByPda(vaultPda);
      const onChainVaultResponse = await solanaService.getVaultAccount(vaultPda);

      if (!onChainVaultResponse) {
        if (!dbVault) {
          throw new Error(
            `Vault ${vaultPda} not found on-chain and not in MasterExecutionVault DB.`,
          );
        }
        log.warn("Vault not found on-chain. Keeping existing status.", { vaultPda });
        return dbVault;
      }

      if (onChainVaultResponse.type !== "MASTER") {
        if (!dbVault) {
          throw new Error(
            `Vault ${vaultPda} is not a Master Vault on-chain and not in MasterExecutionVault DB.`,
          );
        }
        log.warn("Vault is not a Master Vault. Keeping existing status.", { vaultPda });
        return dbVault;
      }

      // Now we know it's a Master type with the 'type' property
      // We need to extract the actual account data from the response before casting to MasterExecutionVaultAccount
      const { type: _, ...masterAccountData } = onChainVaultResponse;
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
          connect: { walletAddress: (onChainData as any).masterWallet.toString() },
        },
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
        isPaused: onChainData.isPaused,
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
    programId: string = process.env.PROGRAM_ID || "",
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
      currentTier: 1, // Default to Community tier for new vaults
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
    const dbVault = await masterVaultRepository.findMasterVaultByWallet(masterWallet);
    if (!dbVault) return null;

    try {
      const onChainVaultResponse = await solanaService.getVaultAccount(dbVault.vaultPda);
      if (onChainVaultResponse && onChainVaultResponse.type === "MASTER") {
        const { type: _, ...masterAccountData } = onChainVaultResponse;
        const onChainData = masterAccountData as MasterExecutionVaultAccount;

        // Multi-position migration: serialize the active_positions[4] array.
        // Anchor decodes PositionState as an enum object ({ closed: {}, open: {}, partialClosed: {} }).
        // Normalize to a string so the frontend can compare with "closed" / "open" / "partialClosed".
        // Filter out both never-used slots (assetMint == default) and closed positions.
        const activePositions = (onChainData.activePositions ?? [])
          .map((slot, idx) => {
            const state =
              typeof slot.state === "object" && slot.state !== null
                ? (Object.keys(slot.state as Record<string, unknown>)[0] ?? "closed")
                : String(slot.state ?? "closed");
            return {
              id: Number(slot.positionId),
              slotIndex: idx,
              assetMint: slot.assetMint.toString(),
              state,
              entryPrice: Number(slot.entryPrice),
              size: Number(slot.size),
              realizedProfit: Number(slot.realizedProfit),
              profitTaken: !!slot.profitTaken,
              openedAt: Number(slot.openedAt),
              lastUpdated: Number(slot.lastUpdated),
            };
          })
          .filter(
            (slot) => slot.assetMint !== PublicKey.default.toString() && slot.state !== "closed",
          );

        return {
          ...dbVault,
          positionCounter: Number(onChainData.positionCounter),
          activePositions,
        };
      }
    } catch (e) {
      log.warn("Failed to fetch on-chain data for master vault. Returning DB data only.", {
        masterWallet,
        error: e,
      });
    }

    return dbVault;
  }

  /**
   * Get a master vault by its vault PDA.
   * This wraps the repository lookup for callers that work directly
   * with PDAs.
   */
  async getMasterVaultByPDA(vaultPda: string) {
    const dbVault = await masterVaultRepository.findMasterVaultByPda(vaultPda);
    if (!dbVault) return null;

    try {
      const connection = solanaService.getConnection();
      const pubkey = new PublicKey(vaultPda);

      // Native lamports on the PDA
      const lamports = await connection.getBalance(pubkey, "confirmed");
      const nativeSol = Number(lamports) / 1e9;

      // Find token accounts owned by the PDA and sum wrapped SOL (native token accounts)
      const tokenAccounts = await connection.getParsedTokenAccountsByOwner(pubkey, {
        programId: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
      });

      let wsolSpendable = 0;
      for (const acc of tokenAccounts.value) {
        try {
          const info = acc.account.data.parsed.info as any;
          // isNative true indicates a wrapped SOL token account
          if (info && info.isNative) {
            const tokenUi = Number(info.tokenAmount?.uiAmount || 0);
            const rentReserve = Number(info.rentExemptReserve?.uiAmount || 0);
            // Spendable amount in that token account (exclude rent reserve)
            const spendable = Math.max(0, tokenUi - rentReserve);
            wsolSpendable += spendable;
          }
        } catch {
          // ignore malformed accounts
        }
      }

      const aggregated = nativeSol + wsolSpendable;

      return {
        ...dbVault,
        // Mirror existing API which often expects string numeric fields
        balance: aggregated.toString(),
      };
    } catch (e) {
      log.warn("Failed to compute aggregated on-chain balance. Returning DB value.", {
        vaultPda,
        err: e,
      });
      return dbVault;
    }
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
      orderBy: { totalVolume: "desc" },
    });
  }

  /**
   * Incrementally update trading statistics for a master vault.
   * It tracks cumulative volume, fees, trade count, and the timestamp
   * of the most recent trade.
   */
  async updateMasterVaultStats(masterVaultPda: string, tradeVolume: number, feeAmount: number) {
    return masterVaultRepository.updateMasterVault(masterVaultPda, {
      totalVolume: { increment: BigInt(tradeVolume) },
      totalFeesEarned: { increment: BigInt(feeAmount) },
      totalTrades: { increment: 1 },
      updatedAt: new Date(), // Use updatedAt instead of lastTradeAt
    });
  }

  /**
   * Calculate truly live AUM (Master + Copiers) from on-chain balances.
   * This is heavy (multiple RPC calls) so should only be used for single profile views.
   */
  async getLiveAum(vaultPda: string, solPriceUsd: number): Promise<number> {
    try {
      const dbVault = await masterVaultRepository.findMasterVaultByPda(vaultPda);
      if (!dbVault) return 0;

      const connection = solanaService.getConnection();

      // 1. Get Master Vault live balance
      const masterBalance = await getVaultTotalSolBalance(connection, new PublicKey(vaultPda));

      // 2. Get all copier vaults for this master (including paused to be consistent)
      const copiers = await prisma.copierVault.findMany({
        where: { masterExecutionVaultId: dbVault.id },
        select: { vaultPda: true },
      });

      // 3. Get all copier balances in parallel
      const copierBalances = await Promise.all(
        copiers.map((c) =>
          getVaultTotalSolBalance(connection, new PublicKey(c.vaultPda)).catch(() => 0),
        ),
      );

      const totalSol = masterBalance + copierBalances.reduce((a, b) => a + b, 0);
      return totalSol * solPriceUsd;
    } catch (err) {
      log.warn("Failed to calculate live AUM", { vaultPda, error: err });
      return 0;
    }
  }

  /**
   * Derive the PDA for a master execution vault given a master wallet
   * and program id. It uses a deterministic seed so the same inputs
   * always produce the same vault address.
   */
  private deriveMasterVaultPDA(masterPubkey: PublicKey, programId: string): [PublicKey, number] {
    const programPubkey = new PublicKey(programId);
    return PublicKey.findProgramAddressSync(
      [Buffer.from("master_vault"), masterPubkey.toBuffer()],
      programPubkey,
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
        data: {
          walletAddress,
          displayName: walletAddress.slice(0, 8),
          avatar: getDefaultAvatar(walletAddress),
        },
      });
    }
  }
}

export const masterVaultService = new MasterVaultService();
