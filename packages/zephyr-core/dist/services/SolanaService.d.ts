import { Connection, PublicKey } from "@solana/web3.js";
import { Program } from "@coral-xyz/anchor";
import { Zephyr } from "@zephyr/program";
/**
 * SolanaService provides a shared gateway for interacting with the
 * Zephyr Solana program. It exposes convenience helpers for PDAs,
 * account lookups, balances, and access to the underlying connection.
 */
declare class SolanaService {
    private connection;
    private program;
    /**
     * Initialize the SolanaService with a confirmed connection and
     * Anchor program instance.It prepares a read-only context that
     * other services can use to query on-chain state.
     */
    constructor();
    /**
     * Initialize the Anchor Program client for the Zephyr program.
     * It constructs a lightweight provider using a dummy wallet for
     * read-only operations.
     */
    private initializeProgram;
    /**
     * Derive the PDA for a copier vault given copier and master wallet
     * public keys. This returns the deterministic vault address and its
     * associated bump seed.
     */
    getVaultPDA(copierPubkey: PublicKey, masterPubkey: PublicKey): [PublicKey, number];
    /**
     * Fetch a copier vault account by its on-chain address.
     * It returns the decoded Anchor account or null if the account cannot be loaded.
     */
    getCopierVaultAccount(vaultAddress: string): Promise<{
        copier: PublicKey;
        masterVault: PublicKey;
        balance: BN;
        totalDeposited: BN;
        riskParams: any;
        stats: any;
        isPaused: boolean;
        createdAt: BN;
        bump: number;
        lastSyncedPositionId: BN;
        currentPosition: any;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        copyActive: boolean;
        allowReentryAfterFullExit: boolean;
        totalRealizedProfit: BN;
        highWaterMark: BN;
        dailyLossLamports: BN;
        dailyLossResetTimestamp: BN;
        dailyLossLimitBps: number;
        stopLossTriggerBps: number;
        stopLossSellBps: number;
        stopLossTriggered: boolean;
        dailyLossStartBalance: BN;
        lastDayReset: BN;
    }>;
    /**
     * Fetch a vault account by address and infer whether it is a master or
     * copier vault. It attempts to decode as a master vault first, then as a
     * copier vault, returning null if neither match.
     */
    getVaultAccount(vaultAddress: string): Promise<{
        masterWallet: PublicKey;
        totalDeposits: BN;
        successFeePercent: number;
        volumeFeePercent: number;
        totalVolume: BN;
        totalFeesEarned: BN;
        totalTrades: number;
        isPaused: boolean;
        createdAt: BN;
        bump: number;
        positionCounter: BN;
        currentPosition: any;
        totalRealizedProfit: BN;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        highWaterMark: BN;
        activeCopierCount: number;
        verifiedFlags: number;
        currentTier: number;
        pendingDowngradeTier: number;
        tierConfirmedSlot: BN;
        type: string;
    } | {
        copier: PublicKey;
        masterVault: PublicKey;
        balance: BN;
        totalDeposited: BN;
        riskParams: any;
        stats: any;
        isPaused: boolean;
        createdAt: BN;
        bump: number;
        lastSyncedPositionId: BN;
        currentPosition: any;
        takeProfitTriggerBps: number;
        takeProfitSellBps: number;
        copyActive: boolean;
        allowReentryAfterFullExit: boolean;
        totalRealizedProfit: BN;
        highWaterMark: BN;
        dailyLossLamports: BN;
        dailyLossResetTimestamp: BN;
        dailyLossLimitBps: number;
        stopLossTriggerBps: number;
        stopLossSellBps: number;
        stopLossTriggered: boolean;
        dailyLossStartBalance: BN;
        lastDayReset: BN;
        type: string;
    }>;
    /**
     * Derive the PDA for a master execution vault from the master's
     * public key. This uses a fixed seed so each master wallet maps to
     * a single predictable vault address.
     */
    getMasterVaultPDA(masterPubkey: PublicKey): [PublicKey, number];
    /**
     * Get the SOL balance for a wallet address as a BigInt.
     * It returns zero when the balance cannot be fetched due to an error.
     */
    getBalance(walletAddress: string): Promise<bigint>;
    /**
     * Get the underlying Solana connection used by this service.
     * Other components can reuse this connection for additional RPC calls.
     */
    getConnection(): Connection;
    /**
     * Get the public key of the Zephyr program.
     * This exposes the program id so it can be used consistently
     * across the codebase.
     */
    getProgramId(): PublicKey;
    /**
     * Get the Anchor Program instance.
     */
    getProgram(): Program<Zephyr>;
    /**
     * Derive the global Config PDA.
     */
    getConfigPDA(): Promise<[PublicKey, number]>;
    /**
     * Derive the global RiskConfig PDA.
     */
    getRiskConfigPDA(): Promise<[PublicKey, number]>;
}
declare const solanaService: SolanaService;
export default solanaService;
