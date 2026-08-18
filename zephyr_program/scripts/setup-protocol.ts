#!/usr/bin/env tsx
//
// setup-protocol.ts
//
// "Master Setup Script" for the CEO.
// Initializes or Updates:
//   1. Global Config (Fees, Executor)
//   2. Risk Config (Caps, Limits)
//   3. Tier Config (M1, M2, M3)
//
// Usage: npx tsx scripts/setup-protocol.ts
//
// This script uses the authority wallet from Anchor.toml.

import { Connection, PublicKey } from "@solana/web3.js";
import { AnchorProvider, BN, Program, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

dotenv.config();

const PROGRAM_DIR = path.resolve(__dirname, "..");
const ANCHOR_TOML = path.join(PROGRAM_DIR, "Anchor.toml");
const IDL_PATH = path.join(PROGRAM_DIR, "target/idl/zephyr.json");

// --- Configuration Constants ---
// You can adjust these before running the script
const CONFIG_PARAMS = {
  platformFeeBps: 500,        // 5%
  traderFeeBps: 9500,       // 95%
  maxSuccessFeeBps: 5000,   // 50%
  maxVolumeFeeBps: 100,     // 1%
  atomicThreshold: 25,       // single-signature atomic fan-out (CU-bounded; ~28 fits in 1.4M CU)
  slotGraceWindow: 4,
  protocolVersion: 1,
  // The executor we identified from your logs
  trustedExecutor: new PublicKey("FQtMrhPXc6taxXPvMZGjqUDKuDwneBZZX4XdCFFtALWp"),
};

const RISK_PARAMS = {
  maxDrawdownCapPct: 80,
  maxTradeSizeCapPct: 100,
  maxDailyLossBpsCap: 1000,
  maxStopLossBpsCap: 2000,
  minStopLossPct: 1,
  minVaultDepositLamports: new BN(10_000_000), // 0.01 SOL
};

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
  console.log("\n🚀 ZEPHYR MASTER PROTOCOL SETUP");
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
  const [tierPda] = PublicKey.findProgramAddressSync([Buffer.from("tier_config")], programId);

  console.log(`  Cluster:      ${anchorConfig.cluster}`);
  console.log(`  Program ID:   ${programId.toBase58()}`);
  console.log(`  Authority:    ${deployerKeypair.publicKey.toBase58()}`);
  console.log("═".repeat(50));

  // 1. Setup Global Config
  await setupGlobalConfig(program, connection, deployerKeypair.publicKey, configPda);

  // 2. Setup Risk Config
  await setupRiskConfig(program, connection, deployerKeypair.publicKey, riskPda);

  // 3. Setup Tier Config (Initialization only)
  await setupTierConfig(program, connection, deployerKeypair.publicKey, tierPda);

  // 4. Pre-initialize Platform Fee Token Accounts (wSOL, USDC, USDT)
  const { initializePlatformFeeAccounts } = await import("./setup-fee-accounts");
  await initializePlatformFeeAccounts(connection, deployerKeypair, deployerKeypair.publicKey);

  console.log("\n✅ ALL SYSTEMS INITIALIZED AND ACTIVE!");
  console.log("═".repeat(50));
}

async function setupGlobalConfig(program: any, connection: Connection, authority: PublicKey, configPda: PublicKey) {
  const account = await connection.getAccountInfo(configPda);
  
  if (!account) {
    console.log("\n🔹 Initializing Global Config...");
    const tx = await program.methods
      .initializeConfig(
        CONFIG_PARAMS.platformFeeBps,
        CONFIG_PARAMS.traderFeeBps,
        CONFIG_PARAMS.maxSuccessFeeBps,
        CONFIG_PARAMS.maxVolumeFeeBps,
        authority, // fee_wallet
        authority, // admin
        CONFIG_PARAMS.atomicThreshold,
        CONFIG_PARAMS.slotGraceWindow,
        CONFIG_PARAMS.protocolVersion,
        CONFIG_PARAMS.trustedExecutor
      )
      .accounts({
        authority,
        config: configPda,
        systemProgram: "11111111111111111111111111111111",
      })
      .rpc();
    console.log(`   Success! Sig: ${tx}`);
  } else {
    console.log("\n🔹 Global Config already exists. Updating atomicThreshold...");
    const tx = await program.methods
      .updateConfig(
        null, null, null, null, null, null, null,
        CONFIG_PARAMS.atomicThreshold,
        null, null, null
      )
      .accounts({
        authority,
        config: configPda,
      })
      .rpc();
    console.log(`   Success! Sig: ${tx}`);
  }
}

async function setupRiskConfig(program: any, connection: Connection, authority: PublicKey, riskPda: PublicKey) {
  const account = await connection.getAccountInfo(riskPda);
  
  if (!account) {
    console.log("\n🔹 Initializing Risk Config...");
    const tx = await program.methods
      .initializeRiskConfig(
        RISK_PARAMS.maxDrawdownCapPct,
        RISK_PARAMS.maxTradeSizeCapPct,
        RISK_PARAMS.maxDailyLossBpsCap,
        RISK_PARAMS.maxStopLossBpsCap,
        RISK_PARAMS.minStopLossPct,
        RISK_PARAMS.minVaultDepositLamports,
        authority // admin
      )
      .accounts({
        authority,
        risk_config: riskPda,
        systemProgram: "11111111111111111111111111111111",
      })
      .rpc();
    console.log(`   Success! Sig: ${tx}`);
  } else {
    console.log("\n🔹 Risk Config already exists. Skipping initialization.");
  }
}

async function setupTierConfig(program: any, connection: Connection, authority: PublicKey, tierPda: PublicKey) {
  const account = await connection.getAccountInfo(tierPda);
  
  if (!account) {
    console.log("\n🔹 Initializing Tier Config...");
    const tx = await program.methods
      .initializeTierConfig(authority)
      .accounts({
        authority,
        tier_config: tierPda,
        systemProgram: "11111111111111111111111111111111",
      })
      .rpc();
    console.log(`   Success! Sig: ${tx}`);
  } else {
    console.log("\n🔹 Tier Config already exists. Skipping initialization.");
  }
}

main().catch((err) => {
  console.error("\n❌ Setup failed:", err.message);
  process.exit(1);
});
