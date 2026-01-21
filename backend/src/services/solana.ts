import { Connection, PublicKey, Keypair, Transaction } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";

<<<<<<< HEAD
import { Zephyr } from "../target/types/zephyr";
import idl from "../target/idl/zephyr.json";

const SOLANA_RPC_URL =
  process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";

const PROGRAM_ID = new PublicKey(
  process.env.PROGRAM_ID || "6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3",
);

// create connection
const connection = new Connection(SOLANA_RPC_URL, "confirmed");
=======
import { Zephyr } from "../types/zephyr";
import idl from "../idl/solana_program.json";


const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const PROGRAM_ID  = new PublicKey(process.env.PROGRAM_ID || '6LbfrvjpwjUgSuEVokiRjACphViTcXgys17MUu7v7zc3');

// create connection
const connection = new Connection(SOLANA_RPC_URL, 'confirmed');
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c

/**
 * Get Anchor program instance
 * note: this uses dummy wallet since we're only reading data
 * For write operations, we'll need the user's wallet signature
 * @return Program<Zephyr>
 */
export function getProgram(): Program<Zephyr> {
<<<<<<< HEAD
  // create dummy wallet for read-only operations
  const dummyKeypair = Keypair.generate();
  const wallet = new Wallet(dummyKeypair);

  const provider = new AnchorProvider(
    connection,
    wallet,
    AnchorProvider.defaultOptions(),
  );

  return new Program<Zephyr>(idl as Zephyr, provider);
=======
    // create dummy wallet for read-only operations
    const dummyKeypair = Keypair.generate();
    const wallet = new Wallet(dummyKeypair);

    const provider = new AnchorProvider(
        connection,
        wallet,
        AnchorProvider.defaultOptions()
    );

    return new Program<Zephyr>(idl as Zephyr, provider);
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c
}

/**
 * Derive vault PDA address
 */
export function getVaultPDA(
<<<<<<< HEAD
  copierPubkey: PublicKey,
  masterPubkey: PublicKey,
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), copierPubkey.toBuffer(), masterPubkey.toBuffer()],
    PROGRAM_ID,
  );
=======
    copierPubkey: PublicKey,
    masterPubkey: PublicKey
): [PublicKey, number] {
    return PublicKey.findProgramAddressSync(
        [
            Buffer.from('vault'),
            copierPubkey.toBuffer(),
            masterPubkey.toBuffer()
        ],
        PROGRAM_ID
    );
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c
}

/**
 * Get vault account data from on-chain
<<<<<<< HEAD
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
    console.error("Error fetching vault account:", (error as Error).message);
    return null;
  }
=======
 */
export async function getVaultAccount(vaultAddress: string) {
    try {
        const program = getProgram();
        const vaultPubkey = new PublicKey(vaultAddress);

        const vaultAcccount = await program.account.vault.fetch(vaultPubkey);

        return vaultAcccount;
    } catch (error) {
        console.error("Error fetching vault account:", (error as Error).message);
        return null;
    }
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c
}

/**
 * Get SOL balance of a given wallet address
<<<<<<< HEAD
 * @param walletAddress string
 * @return number balance in SOL
 */
export async function getBalance(walletAddress: string): Promise<number> {
  try {
    const pubkey = new PublicKey(walletAddress);
    const balance = await connection.getBalance(pubkey);
    return balance / 1e9; // convert lamports to SOL
  } catch (error) {
    console.error("Error fetching balance:", (error as Error).message);
    return 0;
  }
=======
 */
export async function getBalance(walletAddress: string): Promise<number> {
    try {
        const pubkey = new PublicKey(walletAddress);
        const balance = await connection.getBalance(pubkey);
        return balance / 1e9; // convert lamports to SOL
    } catch (error) {
        console.error("Error fetching balance:", (error as Error).message);
        return 0;
    }
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c
}

/**
 * Get connection instance
 */
export function getConnection(): Connection {
<<<<<<< HEAD
  return connection;
}

=======
    return connection;
}


>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c
/**
 * Get program ID
 */
export function getProgramId(): PublicKey {
<<<<<<< HEAD
  return PROGRAM_ID;
}
=======
    return PROGRAM_ID;
}
>>>>>>> cd445ef29766da3084a0e8c4a686bbf3e4c0ee4c
