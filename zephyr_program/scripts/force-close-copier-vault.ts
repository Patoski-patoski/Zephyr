#!/usr/bin/env tsx

// force-close-copier-vault.ts
// Owner-run script to force-close a copier vault whose on-chain data
// is unreadable due to layout mismatch. Requires the new
// `force_close_copier_vault` instruction to be deployed in the program.

import { Connection, PublicKey, SystemProgram } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

dotenv.config();

const PROGRAM_DIR = path.resolve(__dirname, "..");
const ANCHOR_TOML = path.join(PROGRAM_DIR, "Anchor.toml");
const IDL_PATH = path.join(PROGRAM_DIR, "target/idl/zephyr.json");

function parseAnchorToml(filePath: string): { cluster: string; wallet: string } {
  const raw = fs.readFileSync(filePath, "utf8");
  const config = { cluster: "localnet", wallet: "authority.json" };
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("cluster")) config.cluster = trimmed.split("=")[1].trim().replace(/"/g, "");
    if (trimmed.startsWith("wallet")) config.wallet = trimmed.split("=")[1].trim().replace(/"/g, "");
  }
  return config;
}

function parseArgs(): { keypair: string | null; vaultPda: string | null; masterVault: string | null; help: boolean } {
  const args = process.argv.slice(2);
  let keypair: string | null = null;
  let vaultPda: string | null = null;
  let masterVault: string | null = null;
  let help = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--keypair" || a === "-k") keypair = args[++i];
    else if (a === "--vault" || a === "-v") vaultPda = args[++i];
    else if (a === "--master" || a === "-m") masterVault = args[++i];
    else if (a === "--help" || a === "-h") help = true;
  }
  return { keypair, vaultPda, masterVault, help };
}

function getClusterRpc(cluster: string): string {
  const clusters: Record<string, string> = {
    devnet: "https://api.devnet.solana.com",
    mainnet: "https://api.mainnet-beta.solana.com",
    localnet: "http://127.0.0.1:8899",
  };
  return clusters[cluster] || cluster;
}

function loadKeypair(input: string) {
  const keyPath = input.startsWith("~")
    ? path.join(process.env.HOME || "", input.slice(1))
    : path.isAbsolute(input)
    ? input
    : path.join(PROGRAM_DIR, input);
  if (!fs.existsSync(keyPath)) throw new Error(`Keypair not found: ${keyPath}`);
  return require("@solana/web3.js").Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(keyPath, "utf8"))));
}

async function main() {
  const opts = parseArgs();
  if (opts.help || !opts.vaultPda || !opts.masterVault) {
    console.log("Usage: npx tsx scripts/force-close-copier-vault.ts --vault <VAULT_PDA> --master <MASTER_VAULT_PDA> [--keypair <PATH>]");
    console.log("
This script requires the owner copier keypair to run and the deployed program to include `force_close_copier_vault`.");
    process.exit(0);
  }

  const anchorConfig = parseAnchorToml(ANCHOR_TOML);
  const rpcUrl = getClusterRpc(anchorConfig.cluster);
  const keypairPath = opts.keypair || anchorConfig.wallet;
  const deployerKeypair = loadKeypair(keypairPath);

  const IDL = JSON.parse(fs.readFileSync(IDL_PATH, "utf8"));
  const programId = new PublicKey(IDL.address);
  const connection = new Connection(rpcUrl, "confirmed");
  const wallet = new Wallet(deployerKeypair);
  const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
  const program = new Program(IDL as any, provider);

  const vaultPda = new PublicKey(opts.vaultPda!);
  const masterPda = new PublicKey(opts.masterVault!);

  console.log(`Cluster: ${anchorConfig.cluster}`);
  console.log(`Program ID: ${programId.toBase58()}`);
  console.log(`Copier (signer): ${deployerKeypair.publicKey.toBase58()}`);
  console.log(`Vault PDA: ${vaultPda.toBase58()}`);
  console.log(`Master Vault PDA: ${masterPda.toBase58()}`);

  // Check vault exists
  const vaultInfo = await connection.getAccountInfo(vaultPda);
  if (!vaultInfo) {
    console.error(`No account found at ${vaultPda.toBase58()}`);
    process.exit(1);
  }

  console.log(`Current vault size: ${vaultInfo.data.length} bytes`);
  console.log("Sending force_close_copier_vault transaction...");

  try {
    const tx = await (program.methods as any)
      .forceCloseCopierVault()
      .accounts({
        copier: deployerKeypair.publicKey,
        copierVault: vaultPda,
        masterVault: masterPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    console.log(`Force-close tx sent: ${tx}`);
    console.log(`Explorer: https://solscan.io/tx/${tx}?cluster=${anchorConfig.cluster}`);
  } catch (err: any) {
    console.error("Force-close failed:", err.message || err);
    if (err.logs) console.error("Program logs:", err.logs);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Unexpected error:", err);
  process.exit(1);
});
