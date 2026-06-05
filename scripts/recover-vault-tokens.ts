#!/usr/bin/env tsx
//
// recover-vault-tokens.ts
//
// One-time (or repeated) recovery: sweep stranded SPL tokens from a master
// vault's token accounts back to the master's personal wallet ATAs.
//
// Use case: a master has tokens left in their vault from before the
// multi-position migration, or from positions that were manually closed
// off-protocol. The protocol's normal SELL instruction can't help here
// because it requires an open on-chain position; this script calls the
// `recover_vault_tokens` instruction which transfers the full balance
// from each vault ATA to the master's ATA (and closes the empty vault
// ATA to recover rent).
//
// Usage:
//   # Default mints (wSOL, JUP, USDC, BONK, RAY, PYTH, JTO, WIF):
//   npx tsx scripts/recover-vault-tokens.ts
//
//   # Specific mints:
//   npx tsx scripts/recover-vault-tokens.ts --mints So111...,JUPyiwr...
//
//   # Dry-run (show balances, don't send tx):
//   npx tsx scripts/recover-vault-tokens.ts --dry-run
//
// Requires:
//   - Wallet keypair at the path in Anchor.toml's `wallet` setting
//   - Program deployed with the new `recover_vault_tokens` instruction
//
// The script is idempotent: re-running with the same mint list is safe
// (zero-balance ATAs are skipped, recovered ATAs are closed).

import { Connection, Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY, Transaction, TransactionInstruction } from "@solana/web3.js";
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

// Common mainnet SPL mints (default recovery set).
// Add more mints via --mints if you have other stranded tokens.
const DEFAULT_MINTS: Record<string, string> = {
  wSOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  JUP: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnQT7nz3DLQ8P1",
  WIF: "EKpQGSJtjMFqKZ9KQanSqYXR2FgeUQ5NzJ17v6TDFTf5",
  mSOL: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So",
  ORCA: "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE",
};

function parseArgs(): { mints: PublicKey[]; dryRun: boolean; help: boolean; keypair: string | null } {
  const args = process.argv.slice(2);
  let mints: string[] | null = null;
  let dryRun = false;
  let help = false;
  let keypair: string | null = null;

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--mints" || a === "-m") {
      mints = args[++i].split(",").map((s) => s.trim()).filter(Boolean);
    } else if (a === "--dry-run" || a === "-d") {
      dryRun = true;
    } else if (a === "--help" || a === "-h") {
      help = true;
    } else if (a === "--keypair" || a === "-k") {
      keypair = args[++i];
    }
  }

  if (mints === null) {
    mints = Object.values(DEFAULT_MINTS);
  }

  return {
    mints: mints.map((m) => {
      try {
        return new PublicKey(m);
      } catch (err) {
        throw new Error(`Invalid mint address: ${m}`);
      }
    }),
    dryRun,
    help,
    keypair,
  };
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

function loadKeypair(input: string) {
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

// Build the Associated Token Account creation instruction (idempotent: errors
// harmlessly if the ATA already exists; we filter pre-flight to avoid wasted fees).
function createAtaInstruction(payer: PublicKey, ata: PublicKey, owner: PublicKey, mint: PublicKey): TransactionInstruction {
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

function fmtAmount(raw: string | number, decimals: number): string {
  const n = typeof raw === "string" ? Number(raw) : raw;
  if (!Number.isFinite(n)) return "0";
  return (n / Math.pow(10, decimals)).toFixed(Math.min(decimals, 9));
}

const MINTS_DECIMALS: Record<string, number> = {
  So11111111111111111111111111111111111111112: 9,  // wSOL
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 6,  // USDC
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 6,  // USDT
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: 6,  // JUP
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnQT7nz3DLQ8P1: 5,  // BONK
};

function decimalsFor(mint: PublicKey): number {
  return MINTS_DECIMALS[mint.toBase58()] ?? 9;
}

async function main() {
  const opts = parseArgs();
  if (opts.help) {
    console.log("Usage: npx tsx scripts/recover-vault-tokens.ts [--mints MINT1,MINT2,...] [--dry-run] [--keypair <PATH>]");
    console.log("\nBy default, uses the `wallet` setting in Anchor.toml.");
    console.log("Override with --keypair to point at a different keypair file (e.g. the master wallet).");
    console.log("\nDefault mints: " + Object.entries(DEFAULT_MINTS).map(([k, v]) => `${k}(${v})`).join(", "));
    process.exit(0);
  }

  console.log("\n🛠  Vault Token Recovery");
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

  console.log(`  Cluster:    ${anchorConfig.cluster}`);
  console.log(`  Program ID: ${programId.toBase58()}`);
  console.log(`  Master:     ${deployerKeypair.publicKey.toBase58()}`);
  console.log(`  Vault PDA:  ${vaultPda.toBase58()}`);
  console.log(`  Keypair:    ${keypairPath}`);
  console.log(`  Mints:      ${opts.mints.length} provided`);
  console.log(`  Mode:       ${opts.dryRun ? "DRY-RUN (no tx sent)" : "LIVE"}`);
  console.log("═".repeat(60));

  // Verify vault exists
  const vaultInfo = await connection.getAccountInfo(vaultPda);
  if (!vaultInfo) {
    console.error(`\n❌ No master vault found at ${vaultPda.toBase58()}.`);
    process.exit(1);
  }

  // Pre-flight: build the recovery set
  type Plan = { mint: PublicKey; vaultAta: PublicKey; masterAta: PublicKey; vaultBalance: number; needsAtaCreate: boolean };
  const plan: Plan[] = [];
  let totalLamportsToRecover = 0;

  console.log("\n📊 Pre-flight balances:");
  for (const mint of opts.mints) {
    const vaultAta = getAssociatedTokenAddress(vaultPda, mint);
    const masterAta = getAssociatedTokenAddress(deployerKeypair.publicKey, mint);

    const vaultAcct = await connection.getAccountInfo(vaultAta);
    let vaultBalance = 0;
    if (vaultAcct) {
      // TokenAccount layout: mint(32) + owner(32) + amount(8) + ...
      const data = vaultAcct.data;
      if (data.length >= 72) {
        const buf = data.slice(64, 72);
        vaultBalance = Number(buf.readBigUInt64LE(0));
      }
    }

    const masterAcct = await connection.getAccountInfo(masterAta);
    const needsAtaCreate = !masterAcct;

    const dec = decimalsFor(mint);
    const tag = `${mint.toBase58().slice(0, 4)}..${mint.toBase58().slice(-4)}`;
    const status = vaultBalance > 0
      ? `${fmtAmount(vaultBalance, dec)} (${vaultBalance} raw)`
      : "0 (skip)";
    console.log(`  ${tag}  vault=${status}  masterAta=${needsAtaCreate ? "MISSING (will create)" : "exists"}`);

    if (vaultBalance > 0) {
      plan.push({ mint, vaultAta, masterAta, vaultBalance, needsAtaCreate });
      totalLamportsToRecover += vaultBalance;
    }
  }

  if (plan.length === 0) {
    console.log("\n✅ Nothing to recover. All vault ATAs are empty.");
    process.exit(0);
  }

  console.log(`\n  Total mints to recover: ${plan.length}`);
  console.log(`  Total raw units:        ${totalLamportsToRecover}`);

  if (opts.dryRun) {
    console.log("\nℹ️  Dry-run mode — no transaction sent.");
    process.exit(0);
  }

  // Build the transaction
  const tx = new Transaction();

  // 1. Create any missing master ATAs
  const atasToCreate = plan.filter((p) => p.needsAtaCreate);
  if (atasToCreate.length > 0) {
    console.log(`\n🆕 Creating ${atasToCreate.length} missing master ATA(s)...`);
    for (const p of atasToCreate) {
      tx.add(createAtaInstruction(deployerKeypair.publicKey, p.masterAta, deployerKeypair.publicKey, p.mint));
    }
  }

  // 2. Call recover_vault_tokens
  console.log(`\n📤 Sending recover_vault_tokens transaction...`);
  const recoverIx = await (program.methods as any)
    .recoverVaultTokens(plan.map((p) => p.mint))
    .accounts({
      master: deployerKeypair.publicKey,
      masterVault: vaultPda,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .remainingAccounts(
      plan.flatMap((p) => [
        { pubkey: p.vaultAta, isSigner: false, isWritable: true },
        { pubkey: p.masterAta, isSigner: false, isWritable: true },
      ]),
    )
    .instruction();

  tx.add(recoverIx);

  const sig = await provider.sendAndConfirm(tx, [], { commitment: "confirmed" });
  console.log(`\n✅ Recovery tx sent: ${sig}`);

  // Post-flight: verify balances are now 0 in the vault
  console.log(`\n📊 Post-flight (vault balances should all be 0):`);
  for (const p of plan) {
    const vaultAcct = await connection.getAccountInfo(p.vaultAta);
    let vaultBalance = 0;
    if (vaultAcct) {
      const data = vaultAcct.data;
      if (data.length >= 72) {
        vaultBalance = Number(data.slice(64, 72).readBigUInt64LE(0));
      }
    }
    const tag = `${p.mint.toBase58().slice(0, 4)}..${p.mint.toBase58().slice(-4)}`;
    const dec = decimalsFor(p.mint);
    console.log(`  ${tag}  vault=${fmtAmount(vaultBalance, dec)} (${vaultBalance} raw)`);
  }

  const clusterParam = anchorConfig.cluster === "devnet" ? "devnet" :
    anchorConfig.cluster.includes("mainnet") ? "mainnet" : `custom&customUrl=${encodeURIComponent(rpcUrl)}`;
  console.log(`\n🔗 Explorer: https://solscan.io/tx/${sig}?cluster=${clusterParam}`);
  console.log(`\n🎉 Recovery complete! Check your master wallet for the swept tokens.`);
}

main().catch((err) => {
  console.error("\n❌ Recovery failed:", err.message || err);
  if (err.logs) console.error("Program logs:", err.logs);
  process.exit(1);
});
