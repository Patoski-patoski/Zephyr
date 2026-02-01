import { Connection, PublicKey, Keypair, Transaction } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";

import { Zephyr } from "../target/types/zephyr";
import idl from "../target/idl/zephyr.json";
import logger from "../config/logger";

const SOLANA_RPC_URL =
  process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

const PROGRAM_ID = new PublicKey(
  process.env.PROGRAM_ID || "6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3",
);

// create connection
const connection = new Connection(SOLANA_RPC_URL, "confirmed");

/**
 * Get Anchor program instance
 * note: this uses dummy wallet since we're only reading data
 * For write operations, we'll need the user's wallet signature
 * @return Program<Zephyr>
 */
export function getProgram(): Program<Zephyr> {
  // create dummy wallet for read-only operations
  const dummyKeypair = Keypair.generate();
  const wallet = new Wallet(dummyKeypair);

  const provider = new AnchorProvider(
    connection,
    wallet,
    AnchorProvider.defaultOptions(),
  );

  return new Program<Zephyr>(idl as Zephyr, provider);
}

/**
 * Derive vault PDA address
 */
export function getVaultPDA(
  copierPubkey: PublicKey,
  masterPubkey: PublicKey,
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), copierPubkey.toBuffer(), masterPubkey.toBuffer()],
    PROGRAM_ID,
  );
}

/**
 * Get vault account data from on-chain
 * @param vaultAddress string
 * @return vault account data or null if not found
 */
export async function getVaultAccount(vaultAddress: string) {
  try {
    const program = getProgram();
    const vaultPubkey = new PublicKey(vaultAddress);

    const vaultAcccount = await program.account.vault.fetch(vaultPubkey);

    return vaultAcccount;
  } catch (error) {
    logger.error("Error fetching vault account:", (error as Error).message);
    return null;
  }
}

/**
 * Get SOL balance of a given wallet address
 * @param walletAddress string
 * @return Promise<bigint> balance in lamports
 */
export async function getBalance(walletAddress: string): Promise<bigint> {
  try {
    const pubkey = new PublicKey(walletAddress);
    const balance = await connection.getBalance(pubkey); // balance is a number (lamports)
    return BigInt(balance); // Convert to BigInt directly
  } catch (error) {
    logger.error("Error fetching balance:", (error as Error).message);
    return 0n; // Return 0n for BigInt type
  }
}

/**
 * Get connection instance
 */
export function getConnection(): Connection {
  return connection;
}

/**
 * Get program ID
 */
export function getProgramId(): PublicKey {
  return PROGRAM_ID;
}
