"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SolanaService = void 0;
const web3_js_1 = require("@solana/web3.js");
const anchor_1 = require("@coral-xyz/anchor");
const program_1 = require("@zephyr/program");
const logger_1 = __importDefault(require("../config/logger"));
const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const PROGRAM_ID = new web3_js_1.PublicKey(process.env.PROGRAM_ID || "6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3");
/**
 * SolanaService provides a shared gateway for interacting with the
 * Zephyr Solana program. It exposes convenience helpers for PDAs,
 * account lookups, balances, and access to the underlying connection.
 */
class SolanaService {
    /**
     * Initialize the SolanaService with a confirmed connection and
     * Anchor program instance.It prepares a read-only context that
     * other services can use to query on-chain state.
     */
    constructor() {
        logger_1.default.info(`Program ID: ${PROGRAM_ID}`);
        this.connection = new web3_js_1.Connection(SOLANA_RPC_URL, "confirmed");
        this.program = this.initializeProgram();
    }
    /**
     * Initialize the Anchor Program client for the Zephyr program.
     * It constructs a lightweight provider using a dummy wallet for
     * read-only operations.
     */
    initializeProgram() {
        const dummyKeypair = web3_js_1.Keypair.generate();
        const wallet = new anchor_1.Wallet(dummyKeypair);
        const provider = new anchor_1.AnchorProvider(this.connection, wallet, anchor_1.AnchorProvider.defaultOptions());
        return new anchor_1.Program(program_1.IDL, provider);
    }
    /**
     * Derive the PDA for a copier vault given copier and master wallet
     * public keys. This returns the deterministic vault address and its
     * associated bump seed.
     */
    getVaultPDA(copierPubkey, masterPubkey) {
        return web3_js_1.PublicKey.findProgramAddressSync([Buffer.from("vault"), copierPubkey.toBuffer(), masterPubkey.toBuffer()], PROGRAM_ID);
    }
    /**
     * Fetch a copier vault account by its on-chain address.
     * It returns the decoded Anchor account or null if the account cannot be loaded.
     */
    async getCopierVaultAccount(vaultAddress) {
        try {
            const vaultPubkey = new web3_js_1.PublicKey(vaultAddress);
            return await this.program.account.copierVault.fetch(vaultPubkey);
        }
        catch (error) {
            logger_1.default.error("Error fetching copier vault account:", error);
            return null;
        }
    }
    /**
     * Fetch a vault account by address and infer whether it is a master or
     * copier vault. It attempts to decode as a master vault first, then as a
     * copier vault, returning null if neither match.
     */
    async getVaultAccount(vaultAddress) {
        try {
            const vaultPubkey = new web3_js_1.PublicKey(vaultAddress);
            try {
                const masterAccount = await this.program.account.masterExecutionVault.fetch(vaultPubkey);
                return { type: "MASTER", ...masterAccount };
            }
            catch {
                // if not master, try copier
                try {
                    const copierAccount = await this.program.account.copierVault.fetch(vaultPubkey);
                    return { type: "COPIER", ...copierAccount };
                }
                catch {
                    return null; // not a known vault
                }
            }
        }
        catch (error) {
            logger_1.default.error("Error fetching vault account:", error);
            return null;
        }
    }
    /**
     * Derive the PDA for a master execution vault from the master's
     * public key. This uses a fixed seed so each master wallet maps to
     * a single predictable vault address.
     */
    getMasterVaultPDA(masterPubkey) {
        return web3_js_1.PublicKey.findProgramAddressSync([Buffer.from("master_vault"), masterPubkey.toBuffer()], PROGRAM_ID);
    }
    /**
     * Get the SOL balance for a wallet address as a BigInt.
     * It returns zero when the balance cannot be fetched due to an error.
     */
    async getBalance(walletAddress) {
        try {
            const pubkey = new web3_js_1.PublicKey(walletAddress);
            const balance = await this.connection.getBalance(pubkey);
            return BigInt(balance);
        }
        catch (error) {
            logger_1.default.error("Error fetching balance:", error.message);
            return 0n; // Return 0n for BigInt type
        }
    }
    /**
     * Get the underlying Solana connection used by this service.
     * Other components can reuse this connection for additional RPC calls.
     */
    getConnection() {
        return this.connection;
    }
    /**
     * Get the public key of the Zephyr program.
     * This exposes the program id so it can be used consistently
     * across the codebase.
     */
    getProgramId() {
        return PROGRAM_ID;
    }
    /**
     * Get the Anchor Program instance.
     */
    getProgram() {
        return this.program;
    }
    /**
     * Derive the global Config PDA.
     */
    getConfigPDA() {
        return web3_js_1.PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);
    }
    /**
     * Derive the global RiskConfig PDA.
     */
    getRiskConfigPDA() {
        return web3_js_1.PublicKey.findProgramAddressSync([Buffer.from("risk_config")], PROGRAM_ID);
    }
}
exports.SolanaService = SolanaService;
// Default instance
const solanaService = new SolanaService();
exports.default = solanaService;
