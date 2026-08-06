#!/usr/bin/env tsx
//
// init-program.ts
//
// Zero-config initialization script for Zephyr program.
// Automatically reads cluster, wallet, and program ID from Anchor.toml + program-id.json.
//
// Usage (from zephyr_program/ directory):
//   npx tsx scripts/init-program.ts
//
// Required env vars:
//   EMERGENCY_ADMIN      - Public key of emergency admin wallet
//
// Optional env vars:
//   FEE_WALLET           - Public key that receives protocol fees (defaults to deployer)
//   TIMELOCK_SECONDS     - 172800 (48h) for mainnet, 0 for devnet/localnet
//   UPGRADE_AUTHORITY    - Public key for program upgrades (defaults to deployer)
//   All other params have sensible defaults

import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import { AnchorProvider, BN, Program, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";
import * as path from "path";

//import environment variables from .env if it exists
import * as dotenv from "dotenv";
dotenv.config();

// ── Auto-discovery from Anchor config ──────────────────────────────────────

const PROGRAM_DIR = path.resolve(__dirname, "..");
const ANCHOR_TOML = path.join(PROGRAM_DIR, "Anchor.toml");
const PROGRAM_ID_FILE = path.join(PROGRAM_DIR, "program-id.json");
const IDL_PATH = path.join(PROGRAM_DIR, "target/idl/zephyr.json");

interface AnchorConfig {
  provider: {
    cluster: string;
    wallet: string;
  };
  programs?: {
    devnet?: { zephyr?: string };
    mainnet?: { zephyr?: string };
    localnet?: { zephyr?: string };
  };
}

function parseAnchorToml(filePath: string): AnchorConfig {
  const raw = fs.readFileSync(filePath, "utf8");
  const config: AnchorConfig = {
    provider: { cluster: "localnet", wallet: "authority.json" },
  };

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("cluster")) {
      const value = trimmed.split("=")[1].trim().replace(/"/g, "");
      config.provider.cluster = value;
    }
    if (trimmed.startsWith("wallet")) {
      const value = trimmed.split("=")[1].trim().replace(/"/g, "");
      config.provider.wallet = value;
    }
    // Parse program IDs like: zephyr = "ZEPHPJHpQJZaSYAnn2iqpiVmtjg6m6asn6CDLRCJn7K"
    if (trimmed.startsWith("zephyr")) {
      const value = trimmed.split("=")[1].trim().replace(/"/g, "");
      config.programs = config.programs || {};
      // Determine cluster from the section header (we track it)
    }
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
  return clusters[cluster] || cluster; // Allow full URL if provided
}

function loadKeypair(input: string): Keypair {
  const keyPath = input.startsWith("~")
    ? path.join(process.env.HOME || "", input.slice(1))
    : path.isAbsolute(input)
      ? input
      : path.join(PROGRAM_DIR, input);

  if (fs.existsSync(keyPath)) {
    const raw = JSON.parse(fs.readFileSync(keyPath, "utf8"));
    return Keypair.fromSecretKey(new Uint8Array(raw));
  }
  throw new Error(`Keypair file not found at "${keyPath}". Ensure your wallet file exists.`);
}

// ── Config helpers ─────────────────────────────────────────────────────────


function requireEnv(name: string): string {
  const val = process.env[name];
  if (!val || val === "") throw new Error(`Missing required env var: ${name}`);
  return val;
}

function getEnv(name: string, fallback: string): string {
  const val = process.env[name];
  return val && val !== "" ? val : fallback;
}

// ── Main ───────────────────────────────────────────────────────────────────

function savePdaEnv(pdas: { governance: string; config: string; risk: string; tier: string; tx: string }) {
  const envPath = path.join(PROGRAM_DIR, "scripts/.env");
  if (!fs.existsSync(envPath)) return;

  let content = fs.readFileSync(envPath, "utf8");

  content = content.replace(/^(GOVERNANCE_CONFIG=).*/m, `$1${pdas.governance}`);
  content = content.replace(/^(CONFIG=).*/m, `$1${pdas.config}`);
  content = content.replace(/^(RISK_CONFIG=).*/m, `$1${pdas.risk}`);
  content = content.replace(/^(TIER_CONFIG=).*/m, `$1${pdas.tier}`);
  content = content.replace(/^(INIT_TX=).*/m, `$1${pdas.tx}`);

  fs.writeFileSync(envPath, content);
}

async function main() {
  console.log("\n🔧 Zephyr Program Initialization");
  console.log("═".repeat(50));

  // Load Anchor config
  if (!fs.existsSync(ANCHOR_TOML)) {
    throw new Error(`Anchor.toml not found at ${ANCHOR_TOML}. Run this script from the zephyr_program/ directory.`);
  }
  const anchorConfig = parseAnchorToml(ANCHOR_TOML);

  // Derive RPC URL
  const rpcUrl = getClusterRpc(anchorConfig.provider.cluster);
  console.log(`  Cluster:         ${anchorConfig.provider.cluster}`);
  console.log(`  RPC URL:         ${rpcUrl}`);

  // Load wallet
  const walletPath = anchorConfig.provider.wallet;
  console.log(`  Wallet:          ${walletPath}`);
  const deployerKeypair = loadKeypair(walletPath);
  console.log(`  Authority:       ${deployerKeypair.publicKey.toBase58()}`);

  // Load program ID (prefer actual deployed keypair, fallback to config files)
  let programId: PublicKey;
  const deployedKeypairPath = path.join(PROGRAM_DIR, "target/deploy/zephyr-keypair.json");
  const idlRaw = fs.readFileSync(IDL_PATH, "utf8");
  const idlData = JSON.parse(idlRaw);

  if (idlData.address && typeof idlData.address === "string" && idlData.address.length > 0) {
    programId = new PublicKey(idlData.address);
    console.log(`  Program ID:      ${programId.toBase58()} (from IDL)`);
  } else if (fs.existsSync(deployedKeypairPath)) {
    const raw = JSON.parse(fs.readFileSync(deployedKeypairPath, "utf8"));
    programId = new PublicKey(raw);
    console.log(`  Program ID:      ${programId.toBase58()} (from deploy keypair)`);
  } else if (fs.existsSync(PROGRAM_ID_FILE)) {
    const raw = JSON.parse(fs.readFileSync(PROGRAM_ID_FILE, "utf8"));
    if (Array.isArray(raw)) {
      programId = new PublicKey(raw);
    } else if (typeof raw === "string") {
      programId = new PublicKey(raw);
    } else {
      throw new Error("Invalid program-id.json format.");
    }
    console.log(`  Program ID:      ${programId.toBase58()} (from program-id.json)`);
  } else {
    const anchorRaw = fs.readFileSync(ANCHOR_TOML, "utf8");
    const anchorMatch = anchorRaw.match(/zephyr\s*=\s*"([A-HJ-NP-Za-km-z1-9]{32,44})"/);
    if (anchorMatch) {
      programId = new PublicKey(anchorMatch[1]);
      console.log(`  Program ID:      ${programId.toBase58()} (from Anchor.toml)`);
    } else {
      throw new Error("Could not find program ID. Run 'anchor build && anchor deploy' first.");
    }
  }

  // Load IDL
  if (!fs.existsSync(IDL_PATH)) {
    throw new Error(`IDL not found at ${IDL_PATH}. Run 'anchor build' first.`);
  }
  const IDL = JSON.parse(fs.readFileSync(IDL_PATH, "utf8"));

  // Required env vars
  const emergencyAdmin = new PublicKey(requireEnv("EMERGENCY_ADMIN"));
  const feeWallet = new PublicKey(
    getEnv("FEE_WALLET", deployerKeypair.publicKey.toBase58())
  );

  // Optional params
  const timelock = Number(getEnv("TIMELOCK_SECONDS", "0"));
  const upgradeAuthority = new PublicKey(
    getEnv("UPGRADE_AUTHORITY", deployerKeypair.publicKey.toBase58())
  );
  const platformFeeBps = Number(getEnv("PLATFORM_FEE_BPS", "5000"));
  const traderFeeBps = Number(getEnv("TRADER_FEE_BPS", "5000"));
  const maxSuccessFeeBps = Number(getEnv("MAX_SUCCESS_FEE_BPS", "5000"));
  const maxVolumeFeeBps = Number(getEnv("MAX_VOLUME_FEE_BPS", "5000"));
  const minVolumeFeeBps = Number(getEnv("MIN_VOLUME_FEE_BPS", "50"));
  const atomicThreshold = Number(getEnv("ATOMIC_THRESHOLD", "25"));
  const slotGraceWindow = Number(getEnv("SLOT_GRACE_WINDOW", "4"));
  const trustedExecutor = getEnv("TRUSTED_EXECUTOR")
    ? new PublicKey(getEnv("TRUSTED_EXECUTOR")!)
    : deployerKeypair.publicKey;
  const maxDrawdownPct = Number(getEnv("MAX_DRAWDOWN_PCT", "90"));
  const maxTradeSizePct = Number(getEnv("MAX_TRADE_SIZE_PCT", "100"));
  const maxDailyLossBps = Number(getEnv("MAX_DAILY_LOSS_BPS", "6000"));
  const maxStopLossBps = Number(getEnv("MAX_STOP_LOSS_BPS", "6000"));
  const minStopLossPct = Number(getEnv("MIN_STOP_LOSS_PCT", "1"));
  const minDepositLamports = BigInt(getEnv("MIN_DEPOSIT_LAMPORTS", "100000000"));

  console.log(`  Emergency Admin: ${emergencyAdmin.toBase58()}`);
  console.log(`  Fee Wallet:      ${feeWallet.toBase58()}`);
  console.log("═".repeat(50));

  // Connect
  const connection = new Connection(rpcUrl, "confirmed");
  const wallet = new Wallet(deployerKeypair);
  const provider = new AnchorProvider(connection, wallet, {
    commitment: "confirmed",
    preflightCommitment: "confirmed",
  });

  const program = new Program(IDL as any, provider);

  // Check balance
  const balance = await connection.getBalance(deployerKeypair.publicKey);
  console.log(`\n  Deployer balance: ${(balance / 1e9).toFixed(4)} SOL`);
  if (balance < 0.1 * 1e9) {
    console.error("\n❌ Insufficient SOL for PDA rent. Need at least ~0.1 SOL.");
    process.exit(1);
  }

  // ── PDA derivations ──────────────────────────────────────────────────────
  const [governanceConfigPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("governance_config")],
    programId
  );
  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    programId
  );
  const [riskConfigPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("risk_config")],
    programId
  );
  const [tierConfigPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("tier_config")],
    programId
  );

  const tx = new Transaction();

  // ── Check if already initialized ──────────────────────────────────────────
  const [governanceInfo, configInfo, riskInfo, tierInfo] = await Promise.all([
    connection.getAccountInfo(governanceConfigPda),
    connection.getAccountInfo(configPda),
    connection.getAccountInfo(riskConfigPda),
    connection.getAccountInfo(tierConfigPda),
  ]);

  const alreadyInit = governanceInfo && configInfo && riskInfo && tierInfo;
  if (alreadyInit) {
    console.log("\n✅ All PDAs are already initialized.");
    console.log("\n  PDA Addresses:");
    console.log(`    GovernanceConfig: ${governanceConfigPda.toBase58()}`);
    console.log(`    Config:           ${configPda.toBase58()}`);
    console.log(`    RiskConfig:       ${riskConfigPda.toBase58()}`);
    console.log(`    TierConfig:       ${tierConfigPda.toBase58()}`);
    console.log("\n🎉 Nothing to do. Your program is ready.");
    process.exit(0);
  }

  // ── 1. Initialize Governance Config ──────────────────────────────────────
  console.log("\n[1/4] Building: initialize_governance_config");
  if (!governanceInfo) {
    const ix = await (program.methods as any)
      .initializeGovernanceConfig(
        emergencyAdmin,
        new BN(timelock),
        upgradeAuthority
      )
      .accountsPartial({
        authority: deployerKeypair.publicKey,
        governanceConfig: governanceConfigPda,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    tx.add(ix);
    console.log("  ✅ GovernanceConfig instruction added");
  } else {
    console.log("  ⏭️  Already initialized");
  }

  // ── 2. Initialize Config ─────────────────────────────────────────────────
  console.log("\n[2/4] Building: initialize_config");
  if (!configInfo) {
    const ix = await (program.methods as any)
      .initializeConfig(
        platformFeeBps,
        traderFeeBps,
        maxSuccessFeeBps,
        maxVolumeFeeBps,
        minVolumeFeeBps,
        feeWallet,
        deployerKeypair.publicKey,
        atomicThreshold,
        slotGraceWindow,
        1,
        trustedExecutor
      )
      .accountsPartial({
        authority: deployerKeypair.publicKey,
        config: configPda,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    tx.add(ix);
    console.log("  ✅ Config instruction added");
  } else {
    console.log("  ⏭️  Already initialized");
  }

  // ── 3. Initialize Risk Config ────────────────────────────────────────────
  console.log("\n[3/4] Building: initialize_risk_config");
  if (!riskInfo) {
    const ix = await (program.methods as any)
      .initializeRiskConfig(
        maxDrawdownPct,
        maxTradeSizePct,
        maxDailyLossBps,
        maxStopLossBps,
        minStopLossPct,
        new BN(Number(minDepositLamports)),
        deployerKeypair.publicKey
      )
      .accountsPartial({
        authority: deployerKeypair.publicKey,
        riskConfig: riskConfigPda,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    tx.add(ix);
    console.log("  ✅ RiskConfig instruction added");
  } else {
    console.log("  ⏭️  Already initialized");
  }

  // ── 4. Initialize Tier Config ────────────────────────────────────────────
  console.log("\n[4/4] Building: initialize_tier_config");
  if (!tierInfo) {
    const ix = await (program.methods as any)
      .initializeTierConfig(deployerKeypair.publicKey)
      .accountsPartial({
        authority: deployerKeypair.publicKey,
        tierConfig: tierConfigPda,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
    tx.add(ix);
    console.log("  ✅ TierConfig instruction added");
  } else {
    console.log("  ⏭️  Already initialized");
  }

  if (tx.instructions.length === 0) {
    console.log("\n✅ All PDAs are already initialized. Nothing to do.");
    process.exit(0);
  }

  console.log(`\n📦 ${tx.instructions.length} instructions to execute`);

  // ── Sign and broadcast ───────────────────────────────────────────────────
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash();
  tx.recentBlockhash = blockhash;
  tx.feePayer = deployerKeypair.publicKey;

  const signed = await wallet.signTransaction(tx);
  const signature = await connection.sendRawTransaction(signed.serialize());

  console.log(`\n📡 Transaction sent: ${signature}`);

  const clusterParam = anchorConfig.provider.cluster === "devnet" ? "devnet" :
    anchorConfig.provider.cluster.includes("mainnet") ? "mainnet" : `custom&customUrl=${encodeURIComponent(rpcUrl)}`;
  console.log(`🔗 Explorer: https://solscan.io/tx/${signature}?cluster=${clusterParam}`);

  const result = await connection.confirmTransaction({
    signature,
    blockhash,
    lastValidBlockHeight,
  });

  if (result.value.err) {
    console.error("\n❌ Transaction failed:", result.value.err);
    process.exit(1);
  }

  console.log("\n✅ All PDAs initialized successfully!");
  console.log("\n  PDA Addresses:");
  console.log(`    GovernanceConfig: ${governanceConfigPda.toBase58()}`);
  console.log(`    Config:           ${configPda.toBase58()}`);
  console.log(`    RiskConfig:       ${riskConfigPda.toBase58()}`);
  console.log(`    TierConfig:       ${tierConfigPda.toBase58()}`);
  console.log("\n  PDA addresses saved to scripts/.env");

  savePdaEnv({
    governance: governanceConfigPda.toBase58(),
    config: configPda.toBase58(),
    risk: riskConfigPda.toBase58(),
    tier: tierConfigPda.toBase58(),
    tx: signature,
  });

  console.log("\n🎉 Your program is now ready for vault creation and trading.");
}

main().catch((err) => {
  console.error("\n❌ Fatal error:", err.message);
  process.exit(1);
});
