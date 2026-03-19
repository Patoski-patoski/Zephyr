"use strict";
// backend/src/services/CoperVaultServices
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.copierVaultService = void 0;
const web3_js_1 = require("@solana/web3.js");
const client_1 = require("@prisma/client/runtime/client"); // Import Decimal
const db_1 = require("@zephyr/db");
const CopierVaultRepository_1 = require("./repository/CopierVaultRepository");
const MasterVaultService_1 = require("./MasterVaultService");
const SolanaService_1 = __importDefault(require("./SolanaService"));
const logger_1 = __importDefault(require("../config/logger"));
const ApiError_1 = require("../utils/errors/ApiError");
const log = logger_1.default.child({ module: "CopierVaultService" });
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
    async syncCopierVaultFromChain(vaultPda) {
        log.info(vaultPda, "Syncing copier vault from chain...");
        try {
            const onChainData = (await SolanaService_1.default.getCopierVaultAccount(vaultPda));
            if (!onChainData) {
                log.warn(vaultPda, "Copier vault not found on-chain. Marking as inactive.");
                return CopierVaultRepository_1.copierVaultRepository.updateCopierVault(vaultPda, { isPaused: true });
            }
            const masterWallet = onChainData.masterVault.toString();
            const masterVault = await MasterVaultService_1.masterVaultService.getMasterVaultByWallet(masterWallet);
            if (!masterVault) {
                throw new Error(`Master vault not found for master wallet ${masterWallet}`);
            }
            const updatePayload = {
                programId: SolanaService_1.default.getProgramId().toString(),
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
            const createPayload = {
                vaultPda: vaultPda,
                copier: { connect: { walletAddress: onChainData.copier.toString() } },
                masterExecutionVault: { connect: { id: masterVault.id } },
                masterExecutionVaultPda: onChainData.masterVault.toString(),
                programId: SolanaService_1.default.getProgramId().toString(),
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
                copyRatio: new client_1.Decimal(1.0), // Default value for copyRatio
            };
            const updatedVault = await db_1.prisma.copierVault.upsert({
                where: { vaultPda },
                create: createPayload,
                update: updatePayload,
            });
            log.info(vaultPda, "Successfully synced copier vault.");
            return updatedVault;
        }
        catch (error) {
            log.error(error, vaultPda, "Error syncing copier vault from chain.");
            throw error;
        }
    }
    /**
     * Create Copier Vault linked to a Master Execution Vault.
     * It validates the master/copier relationship, derives the PDA,
     * and persists a new pending copier vault.
     */
    async createCopierVault(copierWallet, masterWallet, riskParams, customName) {
        log.info(copierWallet, masterWallet, "Creating Copier Vault");
        const masterVault = await MasterVaultService_1.masterVaultService.getMasterVaultByWallet(masterWallet);
        if (!masterVault) {
            throw new ApiError_1.NotFoundError("Master trader vault not found.");
        }
        // Prevent a master from copying their own vault
        if (copierWallet === masterWallet) {
            throw new ApiError_1.BadRequestError("Cannot create a copier vault to follow your own master vault.");
        }
        const copierPubkey = new web3_js_1.PublicKey(copierWallet);
        const masterPubkey = new web3_js_1.PublicKey(masterWallet);
        const [vaultPda, bump] = SolanaService_1.default.getVaultPDA(copierPubkey, masterPubkey);
        await this.ensureUserExists(copierWallet);
        const existing = await CopierVaultRepository_1.copierVaultRepository.findCopierVaultByPda(vaultPda.toString());
        if (existing) {
            throw new ApiError_1.BadRequestError("Copier vault already exists for this master-copier pair.");
        }
        return db_1.prisma.copierVault.create({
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
                copyRatio: new client_1.Decimal(1.0),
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
    async getCopierVaultByPDA(vaultPda) {
        return CopierVaultRepository_1.copierVaultRepository.findCopierVaultByPda(vaultPda);
    }
    /**
     * Get all copier vaults that follow a given master wallet.
     * It resolves the master vault first and then returns all linked copier vaults.
     */
    async getCopierVaultsForMaster(masterWallet) {
        const masterVault = await MasterVaultService_1.masterVaultService.getMasterVaultByWallet(masterWallet);
        if (!masterVault) {
            throw new ApiError_1.NotFoundError("Master Execution Vault not found");
        }
        return CopierVaultRepository_1.copierVaultRepository.findCopierVaultsByMasterVault(masterVault.id);
    }
    /**
     * Get all copier vaults owned by a specific copier wallet.
     * This is useful for displaying or managing all strategies a copier is following.
     */
    async getCopierVaultsForCopier(copierWallet) {
        return CopierVaultRepository_1.copierVaultRepository.findCopierVaultsByCopierWallet(copierWallet);
    }
    /**
     * Update aggregated statistics for a copier vault after a trade.
     * It adjusts PnL, trade counts, win rate, and last trade time based
     * on the latest trade outcome.
     */
    async updateCopierVaultStats(copierVaultPda, realizedProfit, isWinningTrade) {
        return CopierVaultRepository_1.copierVaultRepository.updateCopierVault(copierVaultPda, {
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
    async updateRiskParams(vaultPda, params) {
        const updateData = {};
        if (params.maxLossPct !== undefined)
            updateData.maxLossPct = params.maxLossPct;
        if (params.maxTradeSizePct !== undefined)
            updateData.maxTradeSizePct = params.maxTradeSizePct;
        if (params.maxDrawdownPct !== undefined)
            updateData.maxDrawdownPct = params.maxDrawdownPct;
        if (params.stopLossTriggerBps !== undefined)
            updateData.stopLossTriggerBps = params.stopLossTriggerBps;
        if (params.stopLossSellBps !== undefined)
            updateData.stopLossSellBps = params.stopLossSellBps;
        if (params.dailyLossLimitBps !== undefined)
            updateData.dailyLossLimitBps = params.dailyLossLimitBps;
        const updated = await CopierVaultRepository_1.copierVaultRepository.updateCopierVault(vaultPda, updateData);
        // After updating DB, sync from chain to be sure
        await this.syncCopierVaultFromChain(vaultPda);
        return updated;
    }
    /**
     * Ensure there is a user record for the copier wallet.
     * It creates a simple user profile when one does not exist yet.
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
exports.copierVaultService = new CopierVaultService();
