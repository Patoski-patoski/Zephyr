"use strict";
// backend/src/services/ObserverPatternIndexer.ts
// Observer Pattern Indexer - Handles copy trading logic
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.observerPatternIndexer = void 0;
exports.initializeObserverPatternIndexer = initializeObserverPatternIndexer;
const web3_js_1 = require("@solana/web3.js");
const anchor_1 = require("@coral-xyz/anchor");
const program_1 = require("@zephyr/program");
const db_1 = require("@zephyr/db");
const SolanaService_1 = __importDefault(require("./SolanaService"));
const logger_1 = __importDefault(require("../config/logger"));
const bs58_1 = __importDefault(require("bs58"));
const IDL_JSON = program_1.IDL; // Use IDL from package
const log = logger_1.default.child({ module: "ObserverPatternIndexer" });
/**
 * ObserverPatternIndexer handles the copy trading observer pattern.
 * Listens for TradeExecutedEvent and triggers mirror_trade for copiers.
 */
class ObserverPatternIndexer {
    constructor() {
        this.isRunning = false;
        this.eventListenerId = null;
        this.connection = SolanaService_1.default.getConnection();
        // this.program = program; // No longer passed as arg
        const privateKey = process.env.EXECUTOR_PRIVATE_KEY;
        if (!privateKey) {
            throw new Error("EXECUTOR_PRIVATE_KEY not found in environment variables");
        }
        this.executorKeypair = web3_js_1.Keypair.fromSecretKey(bs58_1.default.decode(privateKey));
        // Re-initialize program with executor wallet for signing
        const wallet = new anchor_1.Wallet(this.executorKeypair);
        const provider = new anchor_1.AnchorProvider(this.connection, wallet, anchor_1.AnchorProvider.defaultOptions());
        this.program = new anchor_1.Program(IDL_JSON, provider);
    }
    /**
     * Start listening for TradeExecutedEvent
     */
    async start() {
        if (this.isRunning) {
            log.info("Observer Pattern Indexer already running");
            return;
        }
        this.isRunning = true;
        log.info("🔄 Starting Observer Pattern Indexer for copy trading...");
        this.eventListenerId = this.program.addEventListener("tradeExecutedEvent", async (event, slot, signature) => {
            try {
                await this.handleTradeExecuted(event, slot, signature);
            }
            catch (error) {
                log.error("Error handling TradeExecutedEvent:", {
                    error: error.message,
                    signature,
                });
            }
        });
        log.info("✅ Observer Pattern Indexer active");
    }
    /**
     * Handle TradeExecutedEvent and trigger mirror trades
     */
    async handleTradeExecuted(event, slot, signature) {
        log.info("🔔 TradeExecutedEvent detected", {
            masterVault: event.masterVault.toString(),
            signature,
            slot,
        });
        const masterVaultPda = event.masterVault.toString();
        const copiers = await this.findActiveCopiers(masterVaultPda);
        if (copiers.length === 0) {
            log.debug("No active copiers for this master", { masterVaultPda });
            return;
        }
        log.info(`📊 Found ${copiers.length} copiers to mirror`);
        await this.triggerMirrorTrades(event, copiers, signature);
    }
    /**
     * Find active copiers for a master vault
     */
    async findActiveCopiers(masterVaultPda) {
        try {
            return await db_1.prisma.copierVault.findMany({
                where: {
                    masterExecutionVaultPda: masterVaultPda,
                    isPaused: false,
                    copyActive: true,
                },
                include: {
                    copier: { select: { walletAddress: true, displayName: true } },
                    masterExecutionVault: { select: { masterWallet: true, vaultPda: true } },
                },
            });
        }
        catch (error) {
            log.error("Error finding copiers", { error: error.message });
            return [];
        }
    }
    /**
     * Trigger mirror trades for all copiers
     */
    async triggerMirrorTrades(event, copiers, originalSignature) {
        const results = await Promise.allSettled(copiers.map((copier, idx) => this.executeMirrorTrade(event, copier, idx, originalSignature)));
        const successful = results.filter((r) => r.status === "fulfilled").length;
        const failed = results.filter((r) => r.status === "rejected").length;
        log.info("Mirror trades fan-out complete", { total: copiers.length, successful, failed });
    }
    /**
     * Execute mirror trade for single copier
     */
    async executeMirrorTrade(event, copier, index, originalSignature) {
        // Basic jitter to prevent RPC hammering, though in production we'd use a queue
        await this.sleep(index * 50);
        const shouldMirror = this.shouldMirrorTrade(copier, event);
        if (!shouldMirror.allowed) {
            log.debug("Skipping copier", { copier: copier.vaultPda, reason: shouldMirror.reason });
            return;
        }
        try {
            const masterVaultPubkey = new web3_js_1.PublicKey(copier.masterExecutionVaultPda);
            const copierVaultPubkey = new web3_js_1.PublicKey(copier.vaultPda);
            const assetMint = new web3_js_1.PublicKey(event.tokenOut); // Assuming tokenOut is the asset being bought/sold
            // Derive MasterTrade PDA (Deterministic Slot Execution)
            const [masterTradePda] = web3_js_1.PublicKey.findProgramAddressSync([Buffer.from("master_trade"), masterVaultPubkey.toBuffer()], this.program.programId);
            const [configPda] = web3_js_1.PublicKey.findProgramAddressSync([Buffer.from("config")], this.program.programId);
            // Execute on-chain mirror_trade
            const txSignature = await this.program.methods
                .mirrorTrade({
                masterPositionId: event.positionId || new anchor_1.BN(0), // Ensure positionId is in event
                assetMint: assetMint,
                tradeType: event.tradeType || { buy: {} }, // Match IDL enum
                masterAmount: event.amountIn,
                masterPrice: event.price || new anchor_1.BN(0),
            })
                .accountsPartial({
                copierVault: copierVaultPubkey,
                masterVault: masterVaultPubkey,
                masterTrade: masterTradePda,
                config: configPda,
                authority: this.executorKeypair.publicKey,
            })
                .signers([this.executorKeypair])
                .rpc();
            log.info("✅ Mirror trade executed on-chain", {
                copier: copier.vaultPda,
                signature: txSignature,
            });
            await this.recordMirrorTrade(copier, event, originalSignature, txSignature);
        }
        catch (error) {
            log.error("Failed to execute on-chain mirror trade", {
                copier: copier.vaultPda,
                error: error.message,
            });
            throw error;
        }
    }
    /**
     * Check if copier should mirror trade
     */
    shouldMirrorTrade(copier, _event) {
        if (copier.isPaused)
            return { allowed: false, reason: "Paused" };
        if (!copier.copyActive)
            return { allowed: false, reason: "Copy inactive" };
        if (copier.balance <= BigInt(0))
            return { allowed: false, reason: "No balance" };
        // More complex risk checks can be added here
        return { allowed: true };
    }
    /**
     * Record mirror trade in database
     */
    async recordMirrorTrade(copier, event, originalSig, mirrorSig) {
        try {
            await db_1.prisma.trade.create({
                data: {
                    signature: mirrorSig,
                    vaultPda: copier.vaultPda,
                    vaultType: "COPIER",
                    copierVaultId: copier.id,
                    tokenIn: event.tokenIn.toString(),
                    tokenOut: event.tokenOut.toString(),
                    amountInRaw: BigInt(event.amountIn.toString()),
                    amountOutRaw: BigInt(event.minAmountOut.toString()),
                    // These should be adjusted based on actual fill from on-chain event later
                    amountInDecimal: Number(event.amountIn.toString()) / 1e9,
                    amountOutDecimal: Number(event.minAmountOut.toString()) / 1e9,
                    slippage: 0,
                    status: "CONFIRMED",
                    masterTradeId: originalSig, // Link to master trade signature
                },
            });
            log.info("📝 Mirror trade recorded in DB", { copier: copier.vaultPda });
        }
        catch (error) {
            log.error("Failed to record mirror trade in DB", { error: error.message });
        }
    }
    sleep(ms) {
        return new Promise((r) => setTimeout(r, ms));
    }
    async stop() {
        this.isRunning = false;
        if (this.eventListenerId !== null) {
            await this.program.removeEventListener(this.eventListenerId);
        }
        log.info("🛑 Observer Pattern Indexer stopped");
    }
    async getStats() {
        try {
            const [totalCopiers, activeCopiers, totalMasters, mirrorTrades] = await Promise.all([
                db_1.prisma.copierVault.count({ where: { isPaused: false } }),
                db_1.prisma.copierVault.count({ where: { copyActive: true } }),
                db_1.prisma.masterExecutionVault.count({ where: { isPaused: false } }),
                db_1.prisma.trade.count({ where: { vaultType: "COPIER" } }),
            ]);
            return { isRunning: this.isRunning, totalCopiers, activeCopiers, totalMasters, mirrorTrades };
        }
        catch (error) {
            log.error("Error getting stats", { error: error.message });
            return {
                isRunning: this.isRunning,
                totalCopiers: 0,
                activeCopiers: 0,
                totalMasters: 0,
                mirrorTrades: 0,
            };
        }
    }
}
let observerPatternIndexer = null;
exports.observerPatternIndexer = observerPatternIndexer;
function initializeObserverPatternIndexer() {
    if (!observerPatternIndexer) {
        exports.observerPatternIndexer = observerPatternIndexer = new ObserverPatternIndexer();
    }
    return observerPatternIndexer;
}
