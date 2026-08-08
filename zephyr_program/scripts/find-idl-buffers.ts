#!/usr/bin/env tsx
//
// find-idl-buffers.ts
// 
// Utility script to find and list all stray Anchor IDL buffers owned by your program
// so you can close them and reclaim the locked SOL.
//
// Usage: npx tsx scripts/find-idl-buffers.ts

import { Connection, PublicKey } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";
dotenv.config();

const PROGRAM_DIR = path.resolve(__dirname, "..");
const ANCHOR_TOML = path.join(PROGRAM_DIR, "Anchor.toml");

function parseAnchorToml(filePath: string): { cluster: string; programId: string } {
  const raw = fs.readFileSync(filePath, "utf8");
  let cluster = "localnet";
  let programId = "";
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("cluster")) cluster = trimmed.split("=")[1].trim().replace(/"/g, "");
    if (trimmed.startsWith("zephyr =")) programId = trimmed.split("=")[1].trim().replace(/"/g, "");
  }
  return { cluster, programId };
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

async function main() {
  const config = parseAnchorToml(ANCHOR_TOML);
  if (!config.programId) throw new Error("Could not find zephyr program ID in Anchor.toml");

  console.log(`\n🔍 Searching for stray IDL Buffers...`);
  console.log(`   Program: ${config.programId}`);
  console.log(`   Cluster: ${config.cluster}`);

  const connection = new Connection(getClusterRpc(config.cluster), "confirmed");
  
  // Anchor IDL buffers always start with this 8-byte discriminator:
  // sha256("account:IdlAccount")[..8] => [40, 244, 188, 120, 167, 233, 105, 10]
  // Wait, the buffer itself might not have a discriminator if it's just raw data,
  // but let's fetch all accounts owned by the program and filter by size!
  // IDL buffers are typically > 10KB. We will exclude PDAs we know about (like Config, Vaults, etc).
  // Actually, an easier way is to just fetch accounts and look for the hex discriminator 
  // you saw earlier: 4of4bc78a7e9690a01 (wait, that was a transaction discriminator).
  // Let's just fetch all accounts and filter by size > 10,000 bytes. Your PDAs are all < 1000 bytes.
  
  const accounts = await connection.getProgramAccounts(new PublicKey(config.programId), {
    filters: [
      { dataSize: 14540 + 4 }, // Exactly the IDL size + 4 byte string prefix
    ]
  });

  const exactMatches = await connection.getProgramAccounts(new PublicKey(config.programId));
  
  const suspiciousAccounts = exactMatches.filter(acc => acc.account.data.length > 5000);

  if (suspiciousAccounts.length === 0) {
    console.log(`\n✅ No stray IDL buffers found. Your SOL is safe!`);
    return;
  }

  console.log(`\n⚠️  Found ${suspiciousAccounts.length} potential IDL buffers!\n`);

  let totalReclaimable = 0;
  for (const acc of suspiciousAccounts) {
    const sol = acc.account.lamports / 1e9;
    totalReclaimable += sol;
    console.log(`   Buffer Address: ${acc.pubkey.toBase58()}`);
    console.log(`   Locked SOL:     ${sol} SOL`);
    console.log(`   To reclaim:     anchor idl close ${config.programId} --idl-address ${acc.pubkey.toBase58()}`);
    console.log("");
  }
  
  console.log(`💰 Total Reclaimable: ${totalReclaimable} SOL\n`);
}

main().catch(console.error);
