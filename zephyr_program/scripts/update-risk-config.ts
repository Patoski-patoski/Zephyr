#!/usr/bin/env tsx
//
// update-risk-config.ts
//
// Updates the RiskConfig PDA with new caps.
// Usage: npx tsx scripts/update-risk-config.ts
//
// Must be run by the authority wallet (same as Anchor.toml wallet).

import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { AnchorProvider, BN, Program, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";
dotenv.config();

const PROGRAM_DIR = path.resolve(__dirname, "..");
const ANCHOR_TOML = path.join(PROGRAM_DIR, "Anchor.toml");
const IDL_PATH = path.join(PROGRAM_DIR, "target/idl/zephyr.json");

function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val || val === "") throw new Error(`Missing required env var: ${name}`);
  return val;
}

function getEnv(name: string, fallback: string): string {
  const val = process.env[name];
  return val && val !== "" ? val : fallback;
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
  return require("@solana/web3.js").Keypair.fromSecretKey(new Uint8Array(JSON.parse(fs.readFileSync(keyPath, "utf8"))));
}

async function main() {
  console.log("\n🔧 Updating RiskConfig");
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

  const [riskConfigPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("risk_config")],
    programId
  );

  console.log(`  Program ID:      ${programId.toBase58()}`);
  console.log(`  Authority:       ${deployerKeypair.publicKey.toBase58()}`);
  console.log(`  RiskConfig PDA:  ${riskConfigPda.toBase58()}`);

  const maxDailyLossBpsCap = Number(getEnv("MAX_DAILY_LOSS_BPS_CAP", "6000"));
  const maxStopLossBpsCap = Number(getEnv("MAX_STOP_LOSS_BPS_CAP", "6000"));
  const maxDrawdownCapPct = Number(getEnv("MAX_DRAWDOWN_CAP_PCT", "90"));
  const maxTradeSizeCapPct = Number(getEnv("MAX_TRADE_SIZE_CAP_PCT", "100"));
  const minStopLossPct = Number(getEnv("MIN_STOP_LOSS_PCT", "1"));
  const minVaultDepositLamports = getEnv("MIN_VAULT_DEPOSIT_LAMPORTS", "") !== "" 
    ? new BN(process.env.MIN_VAULT_DEPOSIT_LAMPORTS!) 
    : null;

  console.log(`  max_drawdown_cap_pct:   ${maxDrawdownCapPct}%`);
  console.log(`  max_trade_size_cap_pct: ${maxTradeSizeCapPct}%`);
  console.log(`  max_daily_loss_bps_cap: ${maxDailyLossBpsCap} (${(maxDailyLossBpsCap / 100).toFixed(0)}%)`);
  console.log(`  max_stop_loss_bps_cap:  ${maxStopLossBpsCap} (${(maxStopLossBpsCap / 100).toFixed(0)}%)`);
  console.log(`  min_stop_loss_pct:      ${minStopLossPct}%`);
  console.log(`  min_vault_deposit:      ${minVaultDepositLamports ? minVaultDepositLamports.toString() : "No change"}`);
  console.log("═".repeat(50));

  const tx = new Transaction();
  const ix = await (program.methods as any)
    .updateRiskConfig(
      maxDrawdownCapPct,
      maxTradeSizeCapPct,
      maxDailyLossBpsCap,
      maxStopLossBpsCap,
      minStopLossPct,
      minVaultDepositLamports, 
      null, null, null, null
    )
    .accountsPartial({
      authority: deployerKeypair.publicKey,
      riskConfig: riskConfigPda,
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

  console.log("\n✅ RiskConfig updated successfully!");
}

main().catch((err) => {
  console.error("\n❌ Fatal error:", err.message);
  process.exit(1);
});
