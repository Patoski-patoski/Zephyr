#!/usr/bin/env tsx
//
// force-close-master-vault.ts
//
// Last-resort recovery: force-close a master vault that the on-chain program
// can't deserialize. Bypasses Anchor's Account<'info, MasterExecutionVault>
// wrapper by reading only the `master_wallet` field at a known byte offset
// and comparing it to the signer, then realloc-to-0 + drain-lamports + assign
// to the System Program.
//
// Use case: a master vault whose data is corrupted (e.g. an OLD/NEW struct
// layout mismatch left over from `migrate_master_vault`). Every Anchor-based
// op on the vault returns `AccountDidNotDeserialize` (3003) — BUY, SELL,
// withdraw, even the normal `close_master_vault`. This script provides an
// escape hatch so the master can reclaim the PDA and call
// `initialize_master_vault` again at the same address.
//
// Usage:
//   ANCHOR_PROVIDER=mainnet npx tsx scripts/force-close-master-vault.ts \
//     --keypair /path/to/master-mainnet.json
//
// Requires:
//   - Master wallet keypair (must be the wallet that originally created the
//     vault, since we check the on-chain `master_wallet` against the signer)
//   - Program deployed with the new `force_close_master_vault` instruction
//
// After running:
//   - The PDA is now uninitialized (0 data, 0 lamports, System-owned)
//   - Call initialize_master_vault with the same wallet to get a fresh vault
//     at the same address
//
// This script is destructive and irreversible. It will fail if the on-chain
// `master_wallet` doesn't match the signer. It does NOT check
// `active_copier_count` (the normal close does), but any copiers pointing
// at the dead vault are already broken.

import { Connection, Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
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

function parseArgs(): { keypair: string | null; help: boolean; yes: boolean } {
  const args = process.argv.slice(2);
  let keypair: string | null = null;
  let help = false;
  let yes = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--keypair" || a === "-k") {
      keypair = args[++i];
    } else if (a === "--help" || a === "-h") {
      help = true;
    } else if (a === "--yes" || a === "-y") {
      yes = true;
    }
  }
  return { keypair, help, yes };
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
    : path.isAbsolute(input) ? input : path.join(PROGRAM_DIR, input);
  if (!fs.existsSync(keyPath)) throw new Error(`Keypair not found: ${keyPath}`);
  return Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(keyPath, "utf8"))));
}

async function main() {
  const opts = parseArgs();
  if (opts.help) {
    console.log("Usage: npx tsx scripts/force-close-master-vault.ts [--keypair <PATH>] [--yes]");
    console.log("\nBy default, uses the `wallet` setting in Anchor.toml.");
    console.log("Override with --keypair to point at a different keypair file (e.g. the master wallet).");
    console.log("\nThis script is DESTRUCTIVE — pass --yes to skip the confirmation prompt.");
    process.exit(0);
  }

  console.log("\n⚠️  FORCE-CLOSE MASTER VAULT (last-resort recovery)");
  console.log("═".repeat(60));

  const anchorConfig = parseAnchorToml(ANCHOR_TOML);
  const rpcUrl = getClusterRpc(anchorConfig.cluster);
  const keypairPath = opts.keypair || anchorConfig.wallet;
  const masterKeypair = loadKeypair(keypairPath);

  const IDL = JSON.parse(fs.readFileSync(IDL_PATH, "utf8"));
  const programId = new PublicKey(IDL.address);
  const connection = new Connection(rpcUrl, "confirmed");
  const wallet = new Wallet(masterKeypair);
  const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
  const program = new Program(IDL as any, provider);

  const [vaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("master_vault"), masterKeypair.publicKey.toBuffer()],
    programId,
  );

  console.log(`  Cluster:      ${anchorConfig.cluster}`);
  console.log(`  Program ID:   ${programId.toBase58()}`);
  console.log(`  Master:       ${masterKeypair.publicKey.toBase58()}`);
  console.log(`  Vault PDA:    ${vaultPda.toBase58()}`);
  console.log(`  Keypair:      ${keypairPath}`);
  console.log("═".repeat(60));

  // Check vault exists
  const vaultInfo = await connection.getAccountInfo(vaultPda);
  if (!vaultInfo) {
    console.error(`\n❌ No master vault found at ${vaultPda.toBase58()}.`);
    console.error("   Nothing to close. The PDA is already uninitialized.");
    process.exit(1);
  }

  const oldSize = vaultInfo.data.length;
  const oldLamports = vaultInfo.lamports;
  const storedMaster = new PublicKey(vaultInfo.data.slice(8, 40));

  console.log(`\n  Current vault size:   ${oldSize} bytes`);
  console.log(`  Lamports in vault:    ${(oldLamports / 1e9).toFixed(9)} SOL (${oldLamports} raw)`);
  console.log(`  Stored master_wallet: ${storedMaster.toBase58()}`);
  console.log(`  Signer master_wallet: ${masterKeypair.publicKey.toBase58()}`);

  if (storedMaster.toBase58() !== masterKeypair.publicKey.toBase58()) {
    console.error(`\n❌ The signer is NOT the master of this vault.`);
    console.error(`   Stored:   ${storedMaster.toBase58()}`);
    console.error(`   Signer:   ${masterKeypair.publicKey.toBase58()}`);
    console.error(`   Use the wallet that originally created the vault.`);
    process.exit(1);
  }

  console.log(`\n  ✅ Signer matches stored master_wallet`);

  if (!opts.yes) {
    console.log(`\n  ⚠️  This action is IRREVERSIBLE.`);
    console.log(`     The vault PDA will be reset to uninitialized state.`);
    console.log(`     You will then need to call initialize_master_vault again`);
    console.log(`     with the same wallet to get a fresh vault at the same address.`);
    console.log(`\n  Press Ctrl-C to abort, or re-run with --yes to confirm.`);
    process.exit(0);
  }

  // ── Call force_close_master_vault ───────────────────────────────────────
  console.log(`\n📤 Sending force_close_master_vault transaction...`);
  const tx = await (program.methods as any)
    .forceCloseMasterVault()
    .accounts({
      master: masterKeypair.publicKey,
      masterVault: vaultPda,
      systemProgram: SystemProgram.programId,
    })
    .rpc();

  console.log(`\n✅ Force-close tx sent: ${tx}`);

  // Verify the account is now uninitialized
  const updatedInfo = await connection.getAccountInfo(vaultPda);
  if (!updatedInfo) {
    console.log(`\n  ✓ Vault PDA no longer exists (fully reclaimed by runtime)`);
  } else {
    console.log(`\n  Vault state after close:`);
    console.log(`    data length:  ${updatedInfo.data.length} bytes`);
    console.log(`    lamports:     ${updatedInfo.lamports} (0 = drained)`);
    console.log(`    owner:        ${updatedInfo.owner.toBase58()} (should be 1111...1111)`);
  }

  const clusterParam = anchorConfig.cluster === "devnet" ? "devnet" :
    anchorConfig.cluster.includes("mainnet") ? "mainnet" : `custom&customUrl=${encodeURIComponent(rpcUrl)}`;
  console.log(`\n🔗 Explorer: https://solscan.io/tx/${tx}?cluster=${clusterParam}`);
  console.log(`\n🎉 Force-close complete!`);
  console.log(`\n  Next step: call initialize_master_vault with the same wallet to recreate the vault at ${vaultPda.toBase58()}.`);
}

main().catch((err) => {
  console.error("\n❌ Force-close failed:", err.message || err);
  if (err.logs) console.error("Program logs:", err.logs);
  process.exit(1);
});
