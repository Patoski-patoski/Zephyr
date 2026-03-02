import { Connection, PublicKey, Keypair } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import { Zephyr } from "../target/types/zephyr";
import idl from "../target/idl/zephyr.json";
import logger from "../config/logger";

const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

const PROGRAM_ID = new PublicKey(
  process.env.PROGRAM_ID || "6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3",
);

/**
 * SolanaService provides a shared gateway for interacting with the
 * Zephyr Solana program. It exposes convenience helpers for PDAs,
 * account lookups, balances, and access to the underlying connection.
 */
class SolanaService {
  private connection: Connection;
  private program: Program<Zephyr>;

  /**
   * Initialize the SolanaService with a confirmed connection and
   * Anchor program instance.It prepares a read-only context that
   * other services can use to query on-chain state.
   */
  constructor() {
    logger.info(`Program ID: ${PROGRAM_ID}`);
    this.connection = new Connection(SOLANA_RPC_URL, "confirmed");
    this.program = this.initializeProgram();
  }

  /**
   * Initialize the Anchor Program client for the Zephyr program.
   * It constructs a lightweight provider using a dummy wallet for
   * read-only operations.
   */
  private initializeProgram(): Program<Zephyr> {
    const dummyKeypair = Keypair.generate();
    const wallet = new Wallet(dummyKeypair);
    const provider = new AnchorProvider(this.connection, wallet, AnchorProvider.defaultOptions());

    return new Program<Zephyr>(idl as Zephyr, provider);
  }

  /**
   * Derive the PDA for a copier vault given copier and master wallet
   * public keys. This returns the deterministic vault address and its
   * associated bump seed.
   */
  public getVaultPDA(copierPubkey: PublicKey, masterPubkey: PublicKey): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), copierPubkey.toBuffer(), masterPubkey.toBuffer()],
      PROGRAM_ID,
    );
  }

  /**
   * Fetch a copier vault account by its on-chain address.
   * It returns the decoded Anchor account or null if the account cannot be loaded.
   */
  public async getCopierVaultAccount(vaultAddress: string) {
    try {
      const vaultPubkey = new PublicKey(vaultAddress);
      return await this.program.account.copierVault.fetch(vaultPubkey);
    } catch (error) {
      logger.error("Error fetching copier vault account:", error);
      return null;
    }
  }

  /**
   * Fetch a vault account by address and infer whether it is a master or
   * copier vault. It attempts to decode as a master vault first, then as a
   * copier vault, returning null if neither match.
   */
  public async getVaultAccount(vaultAddress: string) {
    try {
      const vaultPubkey = new PublicKey(vaultAddress);
      try {
        const masterAccount = await this.program.account.masterExecutionVault.fetch(vaultPubkey);
        return { type: "MASTER", ...masterAccount };
      } catch {
        // if not master, try copier
        try {
          const copierAccount = await this.program.account.copierVault.fetch(vaultPubkey);
          return { type: "COPIER", ...copierAccount };
        } catch {
          return null; // not a known vault
        }
      }
    } catch (error) {
      logger.error("Error fetching vault account:", error);
      return null;
    }
  }

  /**
   * Derive the PDA for a master execution vault from the master's
   * public key. This uses a fixed seed so each master wallet maps to
   * a single predictable vault address.
   */
  // Add this method to your SolanaService class
  public getMasterVaultPDA(masterPubkey: PublicKey): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("master_vault"), masterPubkey.toBuffer()],
      PROGRAM_ID,
    );
  }

  /**
   * Get the SOL balance for a wallet address as a BigInt.
   * It returns zero when the balance cannot be fetched due to an error.
   */
  public async getBalance(walletAddress: string): Promise<bigint> {
    try {
      const pubkey = new PublicKey(walletAddress);
      const balance = await this.connection.getBalance(pubkey);
      return BigInt(balance);
    } catch (error) {
      logger.error("Error fetching balance:", (error as Error).message);
      return 0n; // Return 0n for BigInt type
    }
  }

  /**
   * Get the underlying Solana connection used by this service.
   * Other components can reuse this connection for additional RPC calls.
   */
  public getConnection(): Connection {
    return this.connection;
  }

  /**
   * Get the public key of the Zephyr program.
   * This exposes the program id so it can be used consistently
   * across the codebase.
   */
  public getProgramId(): PublicKey {
    return PROGRAM_ID;
  }

  /**
   * Get the Anchor Program instance.
   */
  public getProgram(): Program<Zephyr> {
    return this.program;
  }

  /**
   * Derive the global Config PDA.
   */
  public async getConfigPDA(): Promise<[PublicKey, number]> {
    return PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);
  }

  /**
   * Derive the global RiskConfig PDA.
   */
  public async getRiskConfigPDA(): Promise<[PublicKey, number]> {
    return PublicKey.findProgramAddressSync([Buffer.from("risk_config")], PROGRAM_ID);
  }
}

// Example usage
const solanaService = new SolanaService();
export default solanaService;
