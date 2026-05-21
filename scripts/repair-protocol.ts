#!/usr/bin/env tsx
//
// repair-protocol.ts
//
// 1. Calls 'emergency_cleanup' to wipe the old, incorrectly-sized Config accounts.
// 2. Re-initializes everything with the correct data structures.

import { Connection, PublicKey } from "@solana/web3.js";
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
    : path.isAbsolute(input) ? input : path.join(PROGRAM_DIR, input);
  if (!fs.existsSync(keyPath)) throw new Error(`Keypair not found: ${keyPath}`);
  return require("@solana/web3.js").Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(keyPath, "utf8"))));
}

async function main() {
  console.log("\n🛠️  REPAIRING ZEPHYR PROTOCOL CONFIGS");
  console.log("═".repeat(50));

  const anchorConfig = parseAnchorToml(ANCHOR_TOML);
  const rpcUrl = getClusterRpc(anchorConfig.cluster);
  const deployerKeypair = loadKeypair(anchorConfig.wallet);

  const IDL = JSON.parse(fs.readFileSync(IDL_PATH, "utf8"));
  const programId = new PublicKey(IDL.address);
  const connection = new Connection(rpcUrl, "confirmed");
  const wallet = new Wallet(deployerKeypair);
  const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
  const program = new Program(IDL as any, provider);

  const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], programId);
  const [riskPda] = PublicKey.findProgramAddressSync([Buffer.from("risk_config")], programId);

  console.log(`  Target Cluster: ${anchorConfig.cluster}`);
  console.log(`  Program ID:     ${programId.toBase58()}`);
  console.log("═".repeat(50));

  // STEP 1: WIPE OLD ACCOUNTS
  console.log("\n🔥 Step 1: Wiping old accounts via emergency_cleanup...");
  try {
    const wipeTx = await (program.methods as any)
      .emergencyCleanup()
      .accountsPartial({
        authority: deployerKeypair.publicKey,
        config: configPda,
        riskConfig: riskPda,
      })
      .rpc();
    console.log(`   ✅ Wipe Success! Sig: ${wipeTx}`);
  } catch (err: any) {
    if (err.message.includes("AccountNotInitialized") || err.message.includes("AccountNotFound")) {
      console.log("   ℹ️  Accounts already missing or wiped. Proceeding...");
    } else {
      console.error(`   ❌ Wipe Failed: ${err.message}`);
      process.exit(1);
    }
  }

  // STEP 2: RUN MASTER SETUP
  console.log("\n🚀 Step 2: Running master setup to recreate accounts...");
  const { execSync } = require("child_process");
  try {
    execSync("npx tsx scripts/setup-protocol.ts", { stdio: "inherit" });
    console.log("\n✨ REPAIR COMPLETE! Trade should work now.");
  } catch (err) {
    console.error("\n❌ Re-initialization failed.");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("\n❌ Fatal error:", err.message);
  process.exit(1);
});
