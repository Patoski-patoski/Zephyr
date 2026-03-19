"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.masterVaultService = void 0;
// backend/src/services/MasterVaultServices
const web3_js_1 = require("@solana/web3.js");
const MasterVaultRepository_1 = require("./repository/MasterVaultRepository");
const db_1 = require("@zephyr/db");
const SolanaService_1 = __importDefault(require("./SolanaService"));
const logger_1 = __importDefault(require("../config/logger"));
const log = logger_1.default.child({ module: "MasterVaultService" });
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
    async syncMasterVaultFromChain(vaultPda) {
        log.info("Syncing master vault from chain...", { vaultPda });
        try {
            const onChainVaultResponse = await SolanaService_1.default.getVaultAccount(vaultPda);
            if (!onChainVaultResponse) {
                log.warn("Vault not found on-chain. Marking as inactive for now.", { vaultPda });
                return MasterVaultRepository_1.masterVaultRepository.updateMasterVault(vaultPda, { isPaused: true });
            }
            if (onChainVaultResponse.type !== "MASTER") {
                log.warn("Vault is not a Master Vault. Marking as inactive for now.", { vaultPda });
                return MasterVaultRepository_1.masterVaultRepository.updateMasterVault(vaultPda, { isPaused: true });
            }
            // Now we know it's a Master type with the 'type' property
            // We need to extract the actual account data from the response before casting to MasterExecutionVaultAccount
            const { type: _, ...masterAccountData } = onChainVaultResponse;
            const onChainData = masterAccountData;
            const createData = {
                vaultPda: vaultPda,
                programId: SolanaService_1.default.getProgramId().toString(),
                bump: onChainData.bump,
                successFeeBps: onChainData.successFeePercent,
                volumeFeeBps: onChainData.volumeFeePercent,
                positionCounter: BigInt(onChainData.positionCounter),
                totalRealizedProfit: BigInt(onChainData.totalRealizedProfit),
                takeProfitTriggerBps: onChainData.takeProfitTriggerBps,
                takeProfitSellBps: onChainData.takeProfitSellBps,
                highWaterMark: BigInt(onChainData.highWaterMark),
                user: {
                    connect: { walletAddress: onChainData.masterWallet.toString() },
                },
            };
            const updateData = {
                programId: SolanaService_1.default.getProgramId().toString(),
                bump: onChainData.bump,
                successFeeBps: onChainData.successFeePercent,
                volumeFeeBps: onChainData.volumeFeePercent,
                positionCounter: BigInt(onChainData.positionCounter),
                totalRealizedProfit: BigInt(onChainData.totalRealizedProfit),
                takeProfitTriggerBps: onChainData.takeProfitTriggerBps,
                takeProfitSellBps: onChainData.takeProfitSellBps,
                highWaterMark: BigInt(onChainData.highWaterMark),
            };
            const updatedVault = await db_1.prisma.masterExecutionVault.upsert({
                where: { vaultPda },
                create: createData,
                update: updateData,
            });
            log.info("Successfully synced master vault.", { vaultPda });
            return updatedVault;
        }
        catch (error) {
            log.error("Error syncing master vault from chain.", { err: error, vaultPda });
            throw error;
        }
    }
    /**
     * Create or update Master Execution Vault for a master trader.
     * It derives the vault PDA, ensures the owning user exists, and
     * upserts the corresponding vault record.
     */
    async createOrUpdateMasterVault(masterWallet, programId = process.env.PROGRAM_ID || "") {
        log.info("Creating/updating Master Execution Vault", { masterWallet });
        const masterPubkey = new web3_js_1.PublicKey(masterWallet);
        const [vaultPda, bump] = this.deriveMasterVaultPDA(masterPubkey, programId);
        await this.ensureUserExists(masterWallet);
        const createInput = {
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
        const updateInput = {
            bump, // only update mutable fields
            updatedAt: new Date(),
        };
        const masterVault = await db_1.prisma.masterExecutionVault.upsert({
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
    async getMasterVaultByWallet(masterWallet) {
        return MasterVaultRepository_1.masterVaultRepository.findMasterVaultByWallet(masterWallet);
    }
    /**
     * Get a master vault by its vault PDA.
     * This wraps the repository lookup for callers that work directly
     * with PDAs.
     */
    async getMasterVaultByPDA(vaultPda) {
        return MasterVaultRepository_1.masterVaultRepository.findMasterVaultByPda(vaultPda);
    }
    /**
     * Get all active master vaults enriched with user and copier count
     * information. This is typically used to power leaderboards or
     * discovery views ordered by total trading volume.
     */
    async getAllActiveMasterVaults() {
        return db_1.prisma.masterExecutionVault.findMany({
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
    async updateMasterVaultStats(masterVaultPda, tradeVolume, feeAmount) {
        return MasterVaultRepository_1.masterVaultRepository.updateMasterVault(masterVaultPda, {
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
    deriveMasterVaultPDA(masterPubkey, programId) {
        const programPubkey = new web3_js_1.PublicKey(programId);
        return web3_js_1.PublicKey.findProgramAddressSync([Buffer.from("master_vault"), masterPubkey.toBuffer()], programPubkey);
    }
    /**
     * Ensure there is a user record for the given wallet address.
     * It creates a minimal user with a generated display name when none is found.
     */
    async ensureUserExists(walletAddress) {
        const user = await db_1.prisma.user.findUnique({ where: { walletAddress } });
        if (!user) {
            await db_1.prisma.user.create({
                data: { walletAddress, displayName: `User_${walletAddress.slice(0, 5)}` },
            });
        }
    }
}
exports.masterVaultService = new MasterVaultService();
