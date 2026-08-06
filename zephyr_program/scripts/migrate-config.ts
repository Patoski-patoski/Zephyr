#!/usr/bin/env tsx
//
// migrate-config.ts
//
// One-time migration: realloc the Config PDA to fit new fields.
// Run this AFTER deploying the updated program and BEFORE using
// update-config.ts or update_config with the new fields.
//
// Usage: npx tsx scripts/migrate-config.ts

import { Connection, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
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
    mainnetBeta: "https://api.mainnet-beta.solana.com",
    localnet: "http://127.0.0.1:8899",
  };
  return clusters[cluster] || cluster;
}

function loadKeypair(input: string) {
  const keyPath = input.startsWith("~")
    ? path.join(process.env.HOME || "", input.slice(1))
    : path.isAbsolute(input) ? input : path.join(PROGRAM_DIR, input);
  if (!fs.existsSync(keyPath)) throw new Error(`Keypair not found: ${keyPath}`);
  return require("@solana/web3.js").Keypair.fromSecretKey(
    new Uint8Array(JSON.parse(fs.readFileSync(keyPath, "utf8")))
  );
}

async function main() {
  console.log("\n🔧 Migrating Config PDA");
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

  console.log(`  Program ID:    ${programId.toBase58()}`);
  console.log(`  Authority:     ${deployerKeypair.publicKey.toBase58()}`);
  console.log(`  Config PDA:    ${configPda.toBase58()}`);

  // Check current size
  const accountInfo = await connection.getAccountInfo(configPda);
  if (!accountInfo) {
    console.error("\n❌ Config PDA not found. Run init-program.ts first.");
    process.exit(1);
  }

  const currentSize = accountInfo.data.length;
  console.log(`\n  Current size:  ${currentSize} bytes`);

  console.log("═".repeat(50));

  const tx = new Transaction();
  const ix = await (program.methods as any)
    .migrateConfig()
    .accountsPartial({
      authority: deployerKeypair.publicKey,
      config: configPda,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  tx.add(ix);

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
  tx.recentBlockhash = blockhash;
  tx.feePayer = deployerKeypair.publicKey;

  const signed = await wallet.signTransaction(tx);
  const signature = await connection.sendRawTransaction(signed.serialize());

  console.log(`\n📡 Transaction sent: ${signature}`);

  const result = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight });
  if (result.value.err) {
    console.error("\n❌ Migration failed:", result.value.err);
    process.exit(1);
  }

  // Verify new size
  const updatedInfo = await connection.getAccountInfo(configPda);
  console.log(`\n✅ Config PDA migrated successfully!`);
  console.log(`   ${currentSize} bytes → ${updatedInfo?.data.length} bytes`);
  console.log("\n   Next steps:");
  console.log("   1. Run update-config.ts to set min_volume_fee_bps and other fields");
  console.log("   2. Example: MIN_VOLUME_FEE_BPS=50 npx tsx scripts/update-config.ts");
}

main().catch((err) => {
  console.error("\n❌ Fatal error:", err.message);
  process.exit(1);
});
