#!/usr/bin/env tsx
//
// update-executor.ts
//
// Updates the Config PDA with a new trusted_executor public key.
// Usage: npx tsx scripts/update-executor.ts <NEW_EXECUTOR_PUBLIC_KEY>
//
// This script must be run by the authority wallet defined in Anchor.toml.

import { Connection, PublicKey, Transaction } from "@solana/web3.js";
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
  const newExecutorStr = process.argv[2];

  if (!newExecutorStr) {
    console.error("\n❌ Error: Please provide the new executor public key as an argument.");
    console.log("Usage: npx tsx scripts/update-executor.ts <PUBLIC_KEY>\n");
    process.exit(1);
  }

  let newExecutorPubkey: PublicKey;
  try {
    newExecutorPubkey = new PublicKey(newExecutorStr);
  } catch (e) {
    console.error(`\n❌ Error: Invalid public key provided: ${newExecutorStr}`);
    process.exit(1);
  }

  console.log("\n🔄 Rotating Trusted Executor");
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

  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    programId
  );

  console.log(`  Program ID:      ${programId.toBase58()}`);
  console.log(`  Authority:       ${deployerKeypair.publicKey.toBase58()}`);
  console.log(`  Config PDA:      ${configPda.toBase58()}`);
  console.log(`  New Executor:    ${newExecutorPubkey.toBase58()}`);
  console.log("═".repeat(50));

  console.log("\n📡 Sending transaction...");

  try {

    await program.methods.updateConfig(
      null, null, null, null, null, null, null,
      0,    // atomic_threshold = 0 forces slot-based for all masters
      null, null, null
    ).accounts({ authority: deployerKeypair.publicKey, config: configPda }).rpc();

    const tx = await (program.methods as any)
      .updateConfig(
        null, // platform_fee_bps
        null, // trader_fee_bps
        null, // max_success_fee_bps
        null, // max_volume_fee_bps
        null, // fee_wallet
        null, // new_authority
        null, // admin
        null, // atomic_threshold
        null, // slot_grace_window
        null, // protocol_version
        newExecutorPubkey // trusted_executor
      )
      .accountsPartial({
        authority: deployerKeypair.publicKey,
        config: configPda,
      })
      .rpc();

    console.log(`\n✅ Success! Transaction signature: ${tx}`);
    console.log(`\nNew trusted_executor set to: ${newExecutorPubkey.toBase58()}`);
  } catch (err: any) {
    console.error("\n❌ Failed to update config:", err.message);
    if (err.logs) {
      console.log("\nProgram Logs:");
      console.log(err.logs.join("\n"));
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("\n❌ Fatal error:", err.message);
  process.exit(1);
});
