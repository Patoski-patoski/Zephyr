import { Connection, PublicKey, Keypair } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import { Zephyr } from "../target/types/zephyr";
import idl from "../target/idl/zephyr.json";
import logger from "../config/logger";
import { prisma } from "../database/client";
import { th } from "zod/v4/locales";

const SOLANA_RPC_URL =
  process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

const PROGRAM_ID = new PublicKey(
  process.env.PROGRAM_ID || "6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3",
);

class SolanaService {
  private connection: Connection;
  private program: Program<Zephyr>;

  constructor() {
    logger.info(`Program ID: ${PROGRAM_ID}`);
    this.connection = new Connection(SOLANA_RPC_URL, "confirmed");
    this.program = this.initializeProgram();
  }

  private initializeProgram(): Program<Zephyr> {
    const dummyKeypair = Keypair.generate();
    const wallet = new Wallet(dummyKeypair);
    const provider = new AnchorProvider(
      this.connection,
      wallet,
      AnchorProvider.defaultOptions(),
    );

    return new Program<Zephyr>(idl as Zephyr, provider);
  }

  public getVaultPDA(
    copierPubkey: PublicKey,
    masterPubkey: PublicKey,
  ): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), copierPubkey.toBuffer(), masterPubkey.toBuffer()],
      PROGRAM_ID,
    );
  }

  public async getCopierVaultAccount(vaultAddress: string) {
    try {
      const vaultPubkey = new PublicKey(vaultAddress);
      const copierAccount =
        await this.program.account.CopierVault.fetch(vaultPubkey);
      return copierAccount;
    } catch (error) {
      logger.error("Error fetching copier vault account:", error);
      return null;
    }
  }

  public async getVaultAccount(vaultAddress: string) {
    try {
      const vaultPubkey = new PublicKey(vaultAddress);
      try {
        const masterAccount =
          await this.program.account.MasterExecutionVault.fetch(vaultPubkey);
        return { type: "MASTER", ...masterAccount };
      } catch (error) {
        // if not master, try copier
        try {
          const copierAccount =
            await this.program.account.CopierVault.fetch(vaultPubkey);
          return { type: "COPIER", ...copierAccount };
        } catch (error) {
          return null; // not a known vault
        }
      }
    } catch (error) {
      logger.error("Error fetching vault account:", error);
      return null;
    }
  }

  // Add this method to your SolanaService class
  public getMasterVaultPDA(masterPubkey: PublicKey): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("master_vault"), masterPubkey.toBuffer()],
      PROGRAM_ID,
    );
  }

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

  public getConnection(): Connection {
    return this.connection;
  }

  public getProgramId(): PublicKey {
    return PROGRAM_ID;
  }
}

// Example usage
const solanaService = new SolanaService();
export default solanaService;
