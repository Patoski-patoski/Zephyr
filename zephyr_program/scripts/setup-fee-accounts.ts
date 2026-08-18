#!/usr/bin/env tsx
//
// setup-fee-accounts.ts
//
// Pre-initializes all token accounts (wSOL, USDC, USDT) for the platform fee wallet.
// Ensures that regular users never pay rent for platform infrastructure.
//
// Usage:
//   npx tsx scripts/setup-fee-accounts.ts
//

import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import {
  getAssociatedTokenAddress,
  createAssociatedTokenAccountIdempotentInstruction,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

dotenv.config();

const PROGRAM_DIR = path.resolve(__dirname, "..");
const ANCHOR_TOML = path.join(PROGRAM_DIR, "Anchor.toml");

const POPULAR_MINTS: Record<string, string> = {
  wSOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
};

function parseAnchorToml(filePath: string): { cluster: string; wallet: string } {
  const raw = fs.readFileSync(filePath, "utf8");
  const config = { cluster: "mainnet", wallet: "authority.json" };
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("cluster")) config.cluster = trimmed.split("=")[1].trim().replace(/"/g, "");
    if (trimmed.startsWith("wallet")) config.wallet = trimmed.split("=")[1].trim().replace(/"/g, "");
  }
  return config;
}

function getClusterRpc(cluster: string): string {
  const clusters: Record<string, string> = {
    devnet: "https://api.devnet.solana.com",
    mainnet: "https://api.mainnet-beta.solana.com",
    localnet: "http://127.0.0.1:8899",
  };
  return clusters[cluster] || cluster;
}

function loadKeypair(input: string): Keypair {
  const keyPath = input.startsWith("~")
    ? path.join(process.env.HOME || "", input.slice(1))
    : path.isAbsolute(input)
    ? input
    : path.join(PROGRAM_DIR, input);
  if (!fs.existsSync(keyPath)) throw new Error(`Keypair not found: ${keyPath}`);
  return Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(keyPath, "utf8"))));
}

export async function initializePlatformFeeAccounts(
  connection: Connection,
  payerKeypair: Keypair,
  feeWalletPubkey: PublicKey,
) {
  console.log(`\n🏦 PRE-INITIALIZING PLATFORM FEE WALLET ACCOUNTS`);
  console.log(`═`.repeat(50));
  console.log(`  Fee Wallet: ${feeWalletPubkey.toBase58()}`);
  console.log(`  Payer:      ${payerKeypair.publicKey.toBase58()}`);

  // 1. Ensure Fee Wallet is rent-exempt for Native SOL
  const feeWalletInfo = await connection.getAccountInfo(feeWalletPubkey);
  const minRent = await connection.getMinimumBalanceForRentExemption(0);
  const currentLamports = feeWalletInfo?.lamports ?? 0;

  if (currentLamports < minRent) {
    const topUp = minRent + 100_000 - currentLamports;
    console.log(`  🔹 Pre-funding native SOL for rent exemption (${(topUp / LAMPORTS_PER_SOL).toFixed(6)} SOL)...`);
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: payerKeypair.publicKey,
        toPubkey: feeWalletPubkey,
        lamports: topUp,
      })
    );
    const sig = await sendAndConfirmTransaction(connection, tx, [payerKeypair]);
    console.log(`     ✅ Native SOL funded. Sig: ${sig}`);
  } else {
    console.log(`  ✅ Native SOL account is already rent-exempt.`);
  }

  // 2. Initialize ATAs for all platform fee tokens (wSOL, USDC, USDT)
  const instructions = [];
  for (const [symbol, mintStr] of Object.entries(POPULAR_MINTS)) {
    const mint = new PublicKey(mintStr);
    const ata = await getAssociatedTokenAddress(mint, feeWalletPubkey);
    const ataInfo = await connection.getAccountInfo(ata);

    if (!ataInfo) {
      console.log(`  🔹 Creating ${symbol} ATA: ${ata.toBase58()}...`);
      instructions.push(
        createAssociatedTokenAccountIdempotentInstruction(
          payerKeypair.publicKey,
          ata,
          feeWalletPubkey,
          mint,
          TOKEN_PROGRAM_ID,
        )
      );
    } else {
      console.log(`  ✅ ${symbol} ATA already exists: ${ata.toBase58()}`);
    }
  }

  if (instructions.length > 0) {
    const tx = new Transaction().add(...instructions);
    const sig = await sendAndConfirmTransaction(connection, tx, [payerKeypair]);
    console.log(`  🎉 All missing Token Accounts initialized! Sig: ${sig}`);
  } else {
    console.log(`  🎉 All platform fee token accounts are fully initialized!`);
  }
  console.log(`═`.repeat(50));
}

async function main() {
  const anchorConfig = parseAnchorToml(ANCHOR_TOML);
  const rpcUrl = getClusterRpc(anchorConfig.cluster);
  const deployerKeypair = loadKeypair(anchorConfig.wallet);
  const connection = new Connection(rpcUrl, "confirmed");

  // Read config from on-chain if available, otherwise default to deployer
  const IDL_PATH = path.join(PROGRAM_DIR, "target/idl/zephyr.json");
  let feeWallet = deployerKeypair.publicKey;

  if (fs.existsSync(IDL_PATH)) {
    try {
      const IDL = JSON.parse(fs.readFileSync(IDL_PATH, "utf8"));
      const programId = new PublicKey(IDL.address);
      const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], programId);
      const configAccount = await connection.getAccountInfo(configPda);
      if (configAccount && configAccount.data.length >= 72) {
        // config.fee_wallet is at offset (8 discriminator + 2 + 2 + 2 + 2 = 16)
        feeWallet = new PublicKey(configAccount.data.slice(16, 48));
      }
    } catch {
      // fallback to deployer
    }
  }

  await initializePlatformFeeAccounts(connection, deployerKeypair, feeWallet);
}

if (require.main === module) {
  main().catch((err) => {
    console.error("\n❌ Setup fee accounts failed:", err.message);
    process.exit(1);
  });
}
