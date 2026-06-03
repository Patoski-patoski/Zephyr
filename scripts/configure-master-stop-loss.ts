#!/usr/bin/env tsx
//
// configure-master-stop-loss.ts
//
// Calls configure_master_stop_loss for all existing master vaults in the DB.
// Uses the deployer wallet from Anchor.toml as the executor signer.
//
// Usage (from zephyr_program/):
//   DATABASE_URL="postgresql://..." npx tsx scripts/configure-master-stop-loss.ts
//
// Or from workspace root:
//   DATABASE_URL="postgresql://..." npm run migrate:stop-loss
//
// Optional env vars:
//   EXECUTOR_PRIVATE_KEY=<base58>  (default: uses wallet from Anchor.toml)
//   STOP_LOSS_TRIGGER_BPS=500      (default: 500 = 5%)
//   STOP_LOSS_SELL_BPS=9900        (default: 9900 = 99%)
//   SOLANA_RPC_URL                 (default: from Anchor.toml cluster)

import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import { Pool } from "pg";
import bs58 from "bs58";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

const PROGRAM_DIR = path.resolve(__dirname, "..");

// Try loading .env from multiple locations
dotenv.config({ path: path.join(__dirname, ".env") });
dotenv.config({ path: path.join(PROGRAM_DIR, ".env") });
dotenv.config();

const ANCHOR_TOML = path.join(PROGRAM_DIR, "Anchor.toml");
const IDL_PATH = path.join(PROGRAM_DIR, "target/idl/zephyr.json");

const STOP_LOSS_TRIGGER_BPS = Number(process.env.STOP_LOSS_TRIGGER_BPS || "500");
const STOP_LOSS_SELL_BPS = Number(process.env.STOP_LOSS_SELL_BPS || "9900");
const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL;

const DATABASE_URL = process.env.DATABASE_URL;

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
  console.log("\nMaster Vault Stop-Loss Migration");
  console.log("=".repeat(50));

  // ── 1. Load Anchor config ──────────────────────────────────
  const anchorConfig = parseAnchorToml(ANCHOR_TOML);
  const rpcUrl = SOLANA_RPC_URL || getClusterRpc(anchorConfig.cluster);

  // Use EXECUTOR_PRIVATE_KEY if provided, otherwise fall back to Anchor wallet
  const executorKeypair = process.env.EXECUTOR_PRIVATE_KEY
    ? Keypair.fromSecretKey(bs58.decode(process.env.EXECUTOR_PRIVATE_KEY))
    : loadKeypair(anchorConfig.wallet);

  const deployerKeypair = loadKeypair(anchorConfig.wallet);

  const IDL = JSON.parse(fs.readFileSync(IDL_PATH, "utf8"));
  const programId = new PublicKey(IDL.address);
  const connection = new Connection(rpcUrl, "confirmed");

  // Provider uses the deployer wallet (pays tx fees + realloc rent)
  const provider = new AnchorProvider(connection, new Wallet(deployerKeypair), { commitment: "confirmed" });
  const program = new Program(IDL as any, provider);

  const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], programId);
  const [riskConfigPda] = PublicKey.findProgramAddressSync([Buffer.from("risk_config")], programId);

  console.log(`  Cluster:       ${anchorConfig.cluster}`);
  console.log(`  RPC:           ${rpcUrl}`);
  console.log(`  Executor:      ${executorKeypair.publicKey.toBase58()}`);
  console.log(`  Rent payer:    ${deployerKeypair.publicKey.toBase58()}`);
  console.log(`  Program ID:    ${programId.toBase58()}`);
  console.log(`  Config PDA:    ${configPda.toBase58()}`);
  console.log(`  RiskConfig PDA: ${riskConfigPda.toBase58()}`);
  console.log(`  Trigger BPS:   ${STOP_LOSS_TRIGGER_BPS} (${(STOP_LOSS_TRIGGER_BPS / 100).toFixed(2)}%)`);
  console.log(`  Sell BPS:      ${STOP_LOSS_SELL_BPS} (${(STOP_LOSS_SELL_BPS / 100).toFixed(2)}%)`);
  console.log("=".repeat(50));

  // ── 2. Verify on-chain accounts ────────────────────────────
  console.log("\nVerifying on-chain accounts...");
  const configAcct = await connection.getAccountInfo(configPda);
  if (!configAcct) throw new Error("Config PDA not found on-chain");
  console.log(`  ✅ Config (owner: ${configAcct.owner.toBase58()})`);

  const riskAcct = await connection.getAccountInfo(riskConfigPda);
  if (!riskAcct) throw new Error("RiskConfig PDA not found on-chain");
  console.log(`  ✅ RiskConfig (owner: ${riskAcct.owner.toBase58()})`);

  const payerBal = await connection.getBalance(deployerKeypair.publicKey);
  console.log(`  Rent payer balance: ${(payerBal / 1e9).toFixed(4)} SOL`);
  if (payerBal < 10_000_000) {
    console.warn("  ⚠️  Low balance — may not have enough for realloc rent + tx fees");
  }
  console.log("=".repeat(50));

  // ── 3. Query DB for master vaults ──────────────────────────
  if (!DATABASE_URL) throw new Error("DATABASE_URL is required");
  const pool = new Pool({ connectionString: DATABASE_URL });
  const { rows: vaults } = await pool.query(
    `SELECT vault_pda, master_wallet FROM master_execution_vaults`,
  );
  await pool.end();

  if (vaults.length === 0) {
    console.log("No master vaults found in database.");
    return;
  }

  console.log(`Found ${vaults.length} vault(s) in DB.\n`);

  // Verify each vault exists on-chain
  for (const v of vaults) {
    const pubkey = new PublicKey(v.vault_pda);
    const acct = await connection.getAccountInfo(pubkey);
    if (acct && acct.owner.equals(programId)) {
      console.log(`  ✅ ${v.vault_pda}`);
    } else {
      console.log(`  ⚠️  ${v.vault_pda} — owner mismatch or not found`);
    }
  }
  console.log("=".repeat(50));

  // ── 4. Configure stop-loss for each vault ──────────────────
  let successCount = 0;
  let failCount = 0;

  for (let i = 0; i < vaults.length; i++) {
    const vault = vaults[i];
    const vaultPubkey = new PublicKey(vault.vault_pda);
    const masterWalletPubkey = new PublicKey(vault.master_wallet);

    console.log(`\n[${i + 1}/${vaults.length}] ${vault.vault_pda}`);

    try {
      const signature = await program.methods
        .configureMasterStopLoss(STOP_LOSS_TRIGGER_BPS, STOP_LOSS_SELL_BPS)
        .accountsPartial({
          executor: executorKeypair.publicKey,
          masterVault: vaultPubkey,
          masterWallet: masterWalletPubkey,
          rentPayer: deployerKeypair.publicKey,
          config: configPda,
          riskConfig: riskConfigPda,
          systemProgram: "11111111111111111111111111111111",
        })
        .signers([executorKeypair])
        .rpc({ commitment: "confirmed" });

      console.log(`  ✅ ${signature}`);
      successCount++;

      // Throttle to avoid rate limits
      await new Promise((resolve) => setTimeout(resolve, 500));
    } catch (err: any) {
      console.error(`  ❌ ${err.message}`);
      if (err.logs) console.error("     Logs:", err.logs.join("\n     "));
      failCount++;
    }
  }

  console.log("\n" + "=".repeat(50));
  console.log(`Complete: ${successCount} succeeded, ${failCount} failed`);
  console.log("=".repeat(50));
}

main().catch((err) => {
  console.error("\nFatal error:", err.message);
  process.exit(1);
});
