import { Connection, PublicKey, Keypair } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import { IDL, Zephyr } from "@zephyr/program";

import logger from "../config/logger";

export class SolanaService {
  private connection: Connection;
  private program: Program<Zephyr>;

  /**
   * Initialize the SolanaService with a confirmed connection and
   * Anchor program instance.It prepares a read-only context that
   * other services can use to query on-chain state.
   */
  constructor() {
    const rpcUrl = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
    const programId = this.getProgramId();
    
    logger.info(`Program ID: ${programId.toBase58()}`);
    logger.info(`Solana RPC: ${rpcUrl}`);
    
    this.connection = new Connection(rpcUrl, "confirmed");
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

    return new Program<Zephyr>(IDL as Zephyr, provider);
  }

  /**
   * Derive the PDA for a copier vault given copier and master wallet
   * public keys. This returns the deterministic vault address and its
   * associated bump seed.
   */
  public getVaultPDA(copierPubkey: PublicKey, masterPubkey: PublicKey): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), copierPubkey.toBuffer(), masterPubkey.toBuffer()],
      this.getProgramId(),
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
  public getMasterVaultPDA(masterPubkey: PublicKey): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("master_vault"), masterPubkey.toBuffer()],
      this.getProgramId(),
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
    return new PublicKey(
      process.env.PROGRAM_ID || "9cNKpsYMLg2a7v6M8jVwZGuzdujKiWHXG6LVQWCtR4GU",
    );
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
  public getConfigPDA(): [PublicKey, number] {
    return PublicKey.findProgramAddressSync([Buffer.from("config")], this.getProgramId());
  }

  /**
   * Derive the global RiskConfig PDA.
   */
  public getRiskConfigPDA(): [PublicKey, number] {
    return PublicKey.findProgramAddressSync([Buffer.from("risk_config")], this.getProgramId());
  }

  public getGovernanceConfigPDA(): [PublicKey, number] {
    return PublicKey.findProgramAddressSync([Buffer.from("governance_config")], this.getProgramId());
  }
}

// Default instance
const solanaService = new SolanaService();
export default solanaService;
