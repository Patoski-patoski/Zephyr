#!/usr/bin/env tsx
//
// initialize-master-vault.ts
//
// One-shot script to initialize a Master Execution Vault via the on-chain
// `initialize_master_vault` instruction. Use case: the previous vault was
// force-closed (or never created) and the master needs the PDA to be
// initialized before they can deposit, trade, etc.
//
// The script uses the same default fee config as the frontend's
// `useMasterVault.createMasterVault` (2000 / 50 / 1000 / 1000) so the
// resulting vault is indistinguishable from one created through the UI.
//
// Usage:
//   npx tsx scripts/initialize-master-vault.ts --keypair /path/to/master.json
//   npx tsx scripts/initialize-master-vault.ts --keypair /path/to/master.json \
//     --no-precreate-atas
//
// Requires:
//   - Master wallet keypair (the wallet that will own the vault)
//   - Program deployed with `initialize_master_vault`
//   - Global Config PDA must already be initialized
//   - PDA at [b"master_vault", master.key()] must be uninitialized
//
// By default, the script also pre-creates the wSOL and USDC ATAs for the
// vault (matching the frontend flow) so future trades don't incur rent
// creation costs. Pass --no-precreate-atas to skip.

import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

dotenv.config();

const PROGRAM_DIR = path.resolve(__dirname, "..");
const ANCHOR_TOML = path.join(PROGRAM_DIR, "Anchor.toml");
const IDL_PATH = path.join(PROGRAM_DIR, "target/idl/zephyr.json");

const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ASSOCIATED_TOKEN_PROGRAM_ID = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SYSVAR_RENT_PUBKEY = new PublicKey("SysvarRent111111111111111111111111111111111");

// Default fee config — matches zephyr-web's useMasterVault.createMasterVault
const DEFAULT_SUCCESS_FEE_BPS = 2000;     // 20%
const DEFAULT_VOLUME_FEE_BPS = 50;        // 0.5%
const DEFAULT_TP_TRIGGER_BPS = 1000;      // 10%
const DEFAULT_TP_SELL_BPS = 1000;         // 10%

// ATAs to pre-create (matches the frontend's list)
const PRECREATE_MINT_LIST: { name: string; mint: string }[] = [
  { name: "wSOL", mint: "So11111111111111111111111111111111111111112" },
  { name: "USDC", mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
];

function parseArgs(): { keypair: string | null; precreateAtas: boolean; help: boolean } {
  const args = process.argv.slice(2);
  let keypair: string | null = null;
  let precreateAtas = true;
  let help = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--keypair" || a === "-k") {
      keypair = args[++i];
    } else if (a === "--no-precreate-atas") {
      precreateAtas = false;
    } else if (a === "--help" || a === "-h") {
      help = true;
    }
  }
  return { keypair, precreateAtas, help };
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

function getAssociatedTokenAddress(owner: PublicKey, mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [owner.toBuffer(), TOKEN_PROGRAM_ID.toBuffer(), mint.toBuffer()],
    ASSOCIATED_TOKEN_PROGRAM_ID,
  )[0];
}

function createAtaInstruction(
  payer: PublicKey,
  ata: PublicKey,
  owner: PublicKey,
  mint: PublicKey,
): TransactionInstruction {
  return new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      { pubkey: payer, isSigner: true, isWritable: true },
      { pubkey: ata, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data: Buffer.alloc(0),
  });
}

async function main() {
  const opts = parseArgs();
  if (opts.help) {
    console.log("Usage: npx tsx scripts/initialize-master-vault.ts [--keypair <PATH>] [--no-precreate-atas]");
    console.log("\nBy default, uses the `wallet` setting in Anchor.toml.");
    console.log("Override with --keypair to point at the master wallet keypair.");
    console.log("\nDefault fees (matches frontend):");
    console.log("  success_fee_percent:   2000 bps (20%)");
    console.log("  volume_fee_percent:     50 bps (0.5%)");
    console.log("  take_profit_trigger:  1000 bps (10%)");
    console.log("  take_profit_sell:     1000 bps (10%)");
    console.log("\nBy default, also pre-creates wSOL + USDC ATAs. Pass --no-precreate-atas to skip.");
    process.exit(0);
  }

  console.log("\n🆕 Master Vault Initialization");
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
  const [configPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    programId,
  );

  console.log(`  Cluster:              ${anchorConfig.cluster}`);
  console.log(`  Program ID:           ${programId.toBase58()}`);
  console.log(`  Master:               ${masterKeypair.publicKey.toBase58()}`);
  console.log(`  Vault PDA:            ${vaultPda.toBase58()}`);
  console.log(`  Config PDA:           ${configPda.toBase58()}`);
  console.log(`  Keypair:              ${keypairPath}`);
  console.log(`  Pre-create ATAs:      ${opts.precreateAtas ? "yes (wSOL, USDC)" : "no"}`);
  console.log("═".repeat(60));

  // Check vault doesn't already exist
  const vaultInfo = await connection.getAccountInfo(vaultPda);
  if (vaultInfo) {
    console.error(`\n❌ Vault PDA already exists at ${vaultPda.toBase58()}.`);
    console.error(`   data length: ${vaultInfo.data.length} bytes`);
    console.error(`   owner:       ${vaultInfo.owner.toBase58()}`);
    console.error(`\n   This script is for uninitialized PDAs only.`);
    console.error(`   If you want to re-initialize, you must first force-close the existing vault.`);
    process.exit(1);
  }

  // Check config exists
  const configInfo = await connection.getAccountInfo(configPda);
  if (!configInfo) {
    console.error(`\n❌ Global Config PDA not found at ${configPda.toBase58()}.`);
    console.error(`   The protocol must be initialized first.`);
    process.exit(1);
  }

  // Pre-flight: confirm master has SOL for rent + tx fees + ATA rent
  const masterBalance = await connection.getBalance(masterKeypair.publicKey);
  console.log(`\n  Master balance: ${(masterBalance / 1e9).toFixed(4)} SOL`);
  const minRequired = 0.05 * 1e9; // vault rent (~0.0028) + 2 ATAs (~0.0028) + tx fees (~0.0001) + buffer
  if (masterBalance < minRequired) {
    console.error(`\n❌ Master balance too low. Need at least 0.05 SOL for vault rent + 2 ATAs + tx fees.`);
    process.exit(1);
  }

  // ── Step 1: Initialize the vault ────────────────────────────────────────
  console.log(`\n📤 Sending initialize_master_vault transaction...`);
  console.log(`   fees: success=${DEFAULT_SUCCESS_FEE_BPS} bps, volume=${DEFAULT_VOLUME_FEE_BPS} bps, TP trigger=${DEFAULT_TP_TRIGGER_BPS} bps, TP sell=${DEFAULT_TP_SELL_BPS} bps`);

  const initTx = await (program.methods as any)
    .initializeMasterVault(
      DEFAULT_SUCCESS_FEE_BPS,
      DEFAULT_VOLUME_FEE_BPS,
      DEFAULT_TP_TRIGGER_BPS,
      DEFAULT_TP_SELL_BPS,
    )
    .accounts({
      master: masterKeypair.publicKey,
      masterVault: vaultPda,
      config: configPda,
      systemProgram: SystemProgram.programId,
    })
    .rpc();

  console.log(`\n✅ Vault initialized: ${initTx}`);

  // Verify the vault now exists
  const newVaultInfo = await connection.getAccountInfo(vaultPda);
  if (!newVaultInfo) {
    console.error(`\n❌ Vault not found after init tx — something went wrong.`);
    process.exit(1);
  }
  console.log(`   Vault size:  ${newVaultInfo.data.length} bytes`);
  console.log(`   Vault owner: ${newVaultInfo.owner.toBase58()}`);

  // ── Step 2: Pre-create wSOL and USDC ATAs (optional) ────────────────────
  if (opts.precreateAtas) {
    console.log(`\n📤 Pre-creating ${PRECREATE_MINT_LIST.length} ATAs...`);
    const tx = new Transaction();
    const atasToCreate: { name: string; mint: PublicKey; ata: PublicKey }[] = [];

    for (const { name, mint } of PRECREATE_MINT_LIST) {
      const mintPk = new PublicKey(mint);
      const ata = getAssociatedTokenAddress(vaultPda, mintPk);
      const info = await connection.getAccountInfo(ata);
      if (info) {
        console.log(`   ${name}: already exists, skipping`);
        continue;
      }
      console.log(`   ${name}: creating ${ata.toBase58()}`);
      atasToCreate.push({ name, mint: mintPk, ata });
      tx.add(createAtaInstruction(masterKeypair.publicKey, ata, vaultPda, mintPk));
    }

    if (atasToCreate.length > 0) {
      const sig = await provider.sendAndConfirm(tx, [], { commitment: "confirmed" });
      console.log(`\n✅ ATA creation tx: ${sig}`);
    } else {
      console.log(`\n   All ATAs already exist.`);
    }
  }

  const clusterParam = anchorConfig.cluster === "devnet" ? "devnet" :
    anchorConfig.cluster.includes("mainnet") ? "mainnet" : `custom&customUrl=${encodeURIComponent(rpcUrl)}`;
  console.log(`\n🔗 Init tx:    https://solscan.io/tx/${initTx}?cluster=${clusterParam}`);
  console.log(`\n🎉 Master vault initialized at ${vaultPda.toBase58()}.`);
  console.log(`   You can now deposit SOL and start trading.`);
}

main().catch((err) => {
  console.error("\n❌ Initialization failed:", err.message || err);
  if (err.logs) console.error("Program logs:", err.logs);
  process.exit(1);
});
