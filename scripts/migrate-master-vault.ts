#!/usr/bin/env tsx
//
// migrate-master-vault.ts
//
// One-time migration for master vaults created on the pre-multi-position
// program version. Calls the on-chain `migrate_master_vault` instruction
// to grow the vault's `active_positions` ledger from 1 slot to 4 slots
// in place. Preserves all vault state (master_wallet, position_counter,
// active_copier_count, ATAs, token balances) — no need to drain/recreate.
//
// Usage:
//   ANCHOR_PROVIDER=mainnet npx tsx scripts/migrate-master-vault.ts
//
// Requires:
//   - Wallet keypair at the path in Anchor.toml's `wallet` setting
//   - Program deployed with the new `migrate_master_vault` instruction
//   - Master has 0 active copiers (constraint not strictly enforced by
//     this instruction, but closing copiers first is recommended)
//
// The script is idempotent: re-running on an already-migrated vault
// simply emits another audit event without re-allocating.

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

function parseArgs(): { keypair: string | null; help: boolean } {
  const args = process.argv.slice(2);
  let keypair: string | null = null;
  let help = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--keypair" || a === "-k") {
      keypair = args[++i];
    } else if (a === "--help" || a === "-h") {
      help = true;
    }
  }
  return { keypair, help };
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
  const opts = parseArgs();
  if (opts.help) {
    console.log("Usage: npx tsx scripts/migrate-master-vault.ts [--keypair <PATH>]");
    console.log("\nBy default, uses the `wallet` setting in Anchor.toml.");
    console.log("Override with --keypair to point at a different keypair file (e.g. the master wallet).");
    process.exit(0);
  }

  console.log("\n🔄 Master Vault Multi-Position Migration");
  console.log("═".repeat(60));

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

  const [vaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("master_vault"), deployerKeypair.publicKey.toBuffer()],
    programId,
  );

  console.log(`  Cluster:      ${anchorConfig.cluster}`);
  console.log(`  Program ID:   ${programId.toBase58()}`);
  console.log(`  Master:       ${deployerKeypair.publicKey.toBase58()}`);
  console.log(`  Vault PDA:    ${vaultPda.toBase58()}`);
  console.log(`  Keypair:      ${keypairPath}`);
  console.log("═".repeat(60));

  // Check vault exists
  const vaultInfo = await connection.getAccountInfo(vaultPda);
  if (!vaultInfo) {
    console.error(`\n❌ No master vault found at ${vaultPda.toBase58()}.`);
    console.error("   Either:");
    console.error("   - This wallet (above) hasn't created a master vault yet");
    console.error("   - You pointed --keypair at the wrong file");
    console.error("   Verify the Master pubkey matches the wallet that created the vault.");
    process.exit(1);
  }

  const oldSize = vaultInfo.data.length;
  console.log(`\n  Current vault size: ${oldSize} bytes`);

  // Pre-flight: confirm we have a sensible balance to cover rent top-up
  const masterBalance = await connection.getBalance(deployerKeypair.publicKey);
  console.log(`  Master balance:     ${(masterBalance / 1e9).toFixed(4)} SOL`);
  if (masterBalance < 0.05 * 1e9) {
    console.error("\n❌ Master balance too low. Need at least 0.05 SOL to cover rent top-up.");
    process.exit(1);
  }

  // ── Call migrate_master_vault ────────────────────────────────────────────
  console.log("\n📤 Sending migrate_master_vault transaction...");
  const tx = await (program.methods as any)
    .migrateMasterVault()
    .accounts({
      master: deployerKeypair.publicKey,
      masterVault: vaultPda,
      systemProgram: "11111111111111111111111111111111111111111",
    })
    .rpc();

  console.log(`\n✅ Migration tx sent: ${tx}`);

  // Verify the new size
  const updatedInfo = await connection.getAccountInfo(vaultPda);
  const newSize = updatedInfo ? updatedInfo.data.length : 0;
  console.log(`\n  Old size: ${oldSize} bytes`);
  console.log(`  New size: ${newSize} bytes`);
  console.log(`  Added:    ${newSize - oldSize} bytes (3 new position slots)`);

  const clusterParam = anchorConfig.cluster === "devnet" ? "devnet" :
    anchorConfig.cluster.includes("mainnet") ? "mainnet" : `custom&customUrl=${encodeURIComponent(rpcUrl)}`;
  console.log(`\n🔗 Explorer: https://solscan.io/tx/${tx}?cluster=${clusterParam}`);

  if (newSize > oldSize) {
    console.log("\n🎉 Migration successful! Your vault can now hold up to 4 positions.");
  } else {
    console.log("\nℹ️  Vault was already at the new size — no-op (event still emitted).");
  }
}

main().catch((err) => {
  console.error("\n❌ Migration failed:", err.message || err);
  if (err.logs) console.error("Program logs:", err.logs);
  process.exit(1);
});
