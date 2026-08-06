#!/usr/bin/env tsx
//
// update-config.ts
//
// Updates the Config PDA fields (fees, limits, wallets, executor).
// Usage: npx tsx scripts/update-config.ts
//
// Must be run by the authority wallet (same as Anchor.toml wallet).
//
// All params are optional — only pass what you want to change.
// Example: MIN_VOLUME_FEE_BPS=50 FEE_WALLET=DAbz... npx tsx scripts/update-config.ts

import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";
dotenv.config();

const PROGRAM_DIR = path.resolve(__dirname, "..");
const ANCHOR_TOML = path.join(PROGRAM_DIR, "Anchor.toml");
const IDL_PATH = path.join(PROGRAM_DIR, "target/idl/zephyr.json");

function getEnv(name: string): string | null {
  const val = process.env[name];
  return val && val !== "" ? val : null;
}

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
  console.log("\n🔧 Updating Config PDA");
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

  // Read current config to show what's changing
  const currentConfig = await program.account.config.fetch(configPda);
  console.log("\n  Current values:");
  console.log(`    platform_fee_bps:       ${currentConfig.platformFeeBps}`);
  console.log(`    trader_fee_bps:         ${currentConfig.traderFeeBps}`);
  console.log(`    max_success_fee_bps:    ${currentConfig.maxSuccessFeeBps}`);
  console.log(`    max_volume_fee_bps:     ${currentConfig.maxVolumeFeeBps}`);
  console.log(`    min_volume_fee_bps:     ${currentConfig.minVolumeFeeBps ?? "not set"}`);
  console.log(`    fee_wallet:             ${currentConfig.feeWallet.toBase58()}`);
  console.log(`    authority:              ${currentConfig.authority.toBase58()}`);
  console.log(`    admin:                  ${currentConfig.admin.toBase58()}`);
  console.log(`    atomic_threshold:       ${currentConfig.atomicThreshold}`);
  console.log(`    slot_grace_window:      ${currentConfig.slotGraceWindow}`);
  console.log(`    trusted_executor:       ${currentConfig.trustedExecutor.toBase58()}`);

  // Parse optional env vars — null means "don't change"
  const platformFeeBps = getEnv("PLATFORM_FEE_BPS") ? Number(getEnv("PLATFORM_FEE_BPS")) : null;
  const traderFeeBps = getEnv("TRADER_FEE_BPS") ? Number(getEnv("TRADER_FEE_BPS")) : null;
  const maxSuccessFeeBps = getEnv("MAX_SUCCESS_FEE_BPS") ? Number(getEnv("MAX_SUCCESS_FEE_BPS")) : null;
  const maxVolumeFeeBps = getEnv("MAX_VOLUME_FEE_BPS") ? Number(getEnv("MAX_VOLUME_FEE_BPS")) : null;
  const minVolumeFeeBps = getEnv("MIN_VOLUME_FEE_BPS") ? Number(getEnv("MIN_VOLUME_FEE_BPS")) : null;
  const feeWallet = getEnv("FEE_WALLET");
  const newAuthority = getEnv("NEW_AUTHORITY");
  const admin = getEnv("ADMIN");
  const atomicThreshold = getEnv("ATOMIC_THRESHOLD") ? Number(getEnv("ATOMIC_THRESHOLD")) : null;
  const slotGraceWindow = getEnv("SLOT_GRACE_WINDOW") ? Number(getEnv("SLOT_GRACE_WINDOW")) : null;
  const protocolVersion = getEnv("PROTOCOL_VERSION") ? Number(getEnv("PROTOCOL_VERSION")) : null;
  const trustedExecutor = getEnv("TRUSTED_EXECUTOR");

  const changes: string[] = [];
  if (platformFeeBps !== null) changes.push(`platform_fee_bps: ${currentConfig.platformFeeBps} → ${platformFeeBps}`);
  if (traderFeeBps !== null) changes.push(`trader_fee_bps: ${currentConfig.traderFeeBps} → ${traderFeeBps}`);
  if (maxSuccessFeeBps !== null) changes.push(`max_success_fee_bps: ${currentConfig.maxSuccessFeeBps} → ${maxSuccessFeeBps}`);
  if (maxVolumeFeeBps !== null) changes.push(`max_volume_fee_bps: ${currentConfig.maxVolumeFeeBps} → ${maxVolumeFeeBps}`);
  if (minVolumeFeeBps !== null) changes.push(`min_volume_fee_bps: ${currentConfig.minVolumeFeeBps ?? 0} → ${minVolumeFeeBps}`);
  if (feeWallet) changes.push(`fee_wallet: ${currentConfig.feeWallet.toBase58()} → ${feeWallet}`);
  if (newAuthority) changes.push(`authority: ${currentConfig.authority.toBase58()} → ${newAuthority}`);
  if (admin) changes.push(`admin: ${currentConfig.admin.toBase58()} → ${admin}`);
  if (atomicThreshold !== null) changes.push(`atomic_threshold: ${currentConfig.atomicThreshold} → ${atomicThreshold}`);
  if (slotGraceWindow !== null) changes.push(`slot_grace_window: ${currentConfig.slotGraceWindow} → ${slotGraceWindow}`);
  if (protocolVersion !== null) changes.push(`protocol_version: ${currentConfig.protocolVersion} → ${protocolVersion}`);
  if (trustedExecutor) changes.push(`trusted_executor: ${currentConfig.trustedExecutor.toBase58()} → ${trustedExecutor}`);

  if (changes.length === 0) {
    console.log("\n⚠️  No changes specified. Set env vars to update config.");
    console.log("   Example: MIN_VOLUME_FEE_BPS=50 FEE_WALLET=DAbz... npx tsx scripts/update-config.ts");
    process.exit(0);
  }

  console.log("\n  Changes:");
  changes.forEach(c => console.log(`    ${c}`));
  console.log("═".repeat(50));

  const tx = new Transaction();
  const ix = await (program.methods as any)
    .updateConfig(
      platformFeeBps,
      traderFeeBps,
      maxSuccessFeeBps,
      maxVolumeFeeBps,
      minVolumeFeeBps,
      feeWallet ? new PublicKey(feeWallet) : null,
      newAuthority ? new PublicKey(newAuthority) : null,
      admin ? new PublicKey(admin) : null,
      atomicThreshold,
      slotGraceWindow,
      protocolVersion,
      trustedExecutor ? new PublicKey(trustedExecutor) : null,
    )
    .accountsPartial({
      authority: deployerKeypair.publicKey,
      config: configPda,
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
    console.error("\n❌ Failed:", result.value.err);
    process.exit(1);
  }

  // Fetch updated config to confirm
  const updated = await program.account.config.fetch(configPda);
  console.log("\n✅ Config updated successfully!");
  console.log("\n  New values:");
  console.log(`    min_volume_fee_bps:     ${updated.minVolumeFeeBps ?? "not set"}`);
  console.log(`    max_volume_fee_bps:     ${updated.maxVolumeFeeBps}`);
  console.log(`    fee_wallet:             ${updated.feeWallet.toBase58()}`);
  console.log(`    trusted_executor:       ${updated.trustedExecutor.toBase58()}`);
}

main().catch((err) => {
  console.error("\n❌ Fatal error:", err.message);
  process.exit(1);
});
