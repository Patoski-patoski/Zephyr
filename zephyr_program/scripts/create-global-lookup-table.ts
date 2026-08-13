#!/usr/bin/env tsx
//
// create-global-lookup-table.ts
//
// Creates a single shared Address Lookup Table (LUT) containing the accounts
// that are constant across every atomic copy-trade transaction: program IDs,
// system/rent programs and the global protocol PDAs.
//
// Why: multi-leg Jupiter routes inside call_trade carry 60+ raw accounts, and
// after Jupiter's own LUTs are applied the remaining static keys still push the
// compiled v0 message past Solana's hard 1232-byte packet limit
// (PACKET_DATA_SIZE). Moving the constant accounts into this shared LUT drops
// ~10 static keys (~320 bytes) and keeps the atomic path signable.
//
// Usage (from zephyr_program/):
//   npm run create:global-lut
//
// Prints the LUT address — wire it into the frontend via
// VITE_GLOBAL_LOOKUP_TABLE_ADDRESS (zephyr-web/.env).
//
// To extend an existing LUT (e.g. after adding new constant accounts), set the
// LUT_ADDRESS env var to skip re-creation:
//   LUT_ADDRESS=<base58> npm run create:global-lut

import { Connection, PublicKey, Transaction, SystemProgram, AddressLookupTableProgram } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

dotenv.config();

const PROGRAM_DIR = path.resolve(__dirname, "..");
const ANCHOR_TOML = path.join(PROGRAM_DIR, "Anchor.toml");
const IDL_PATH = path.join(PROGRAM_DIR, "target/idl/zephyr.json");

// Constant accounts shared by every atomic call_trade transaction.
const JUPITER_PROGRAM = new PublicKey("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4");
const COMPUTE_BUDGET_PROGRAM = new PublicKey("ComputeBudget111111111111111111111111111111");
const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ASSOCIATED_TOKEN_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SYSVAR_RENT = new PublicKey("SysvarRent111111111111111111111111111111111");
const JITO_TIP_WALLET = new PublicKey("96gWu3bPnuJuMvBasevM2XyyidQCZhJZ2z7M6T79K66");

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
  return require("@solana/web3.js").Keypair.fromSecretKey(
    new Uint8Array(JSON.parse(fs.readFileSync(keyPath, "utf8"))),
  );
}

async function sendAndConfirm(connection: Connection, tx: Transaction, signer: any): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;
  tx.sign(signer);
  const sig = await connection.sendRawTransaction(tx.serialize(), {
    skipPreflight: false,
    preflightCommitment: "confirmed",
  });
  await connection.confirmTransaction(
    { signature: sig, blockhash, lastValidBlockHeight },
    "confirmed",
  );
  return sig;
}

async function main() {
  console.log("\n🔍 ZEPHYR GLOBAL LOOKUP TABLE SETUP");
  console.log("═".repeat(50));

  const anchorConfig = parseAnchorToml(ANCHOR_TOML);
  const rpcUrl = getClusterRpc(anchorConfig.cluster);
  const deployerKeypair = loadKeypair(anchorConfig.wallet);

  const IDL = JSON.parse(fs.readFileSync(IDL_PATH, "utf8"));
  const programId = new PublicKey(IDL.address);
  const connection = new Connection(rpcUrl, "confirmed");
  const provider = new AnchorProvider(connection, new Wallet(deployerKeypair), {
    commitment: "confirmed",
  });
  const program = new Program(IDL as any, provider);

  const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], programId);
  const [tierConfigPda] = PublicKey.findProgramAddressSync([Buffer.from("tier_config")], programId);

  let platformFeeWallet: PublicKey;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const configAccount: any = await (program.account as any).config.fetch(configPda);
    platformFeeWallet = configAccount.feeWallet as PublicKey;
  } catch {
    console.warn("  ⚠️  config account not found; omitting platformFeeWallet from LUT.");
    platformFeeWallet = null as unknown as PublicKey;
  }

  const addresses: PublicKey[] = [
    programId,
    JUPITER_PROGRAM,
    COMPUTE_BUDGET_PROGRAM,
    SystemProgram.programId,
    TOKEN_PROGRAM,
    ASSOCIATED_TOKEN_PROGRAM,
    SYSVAR_RENT,
    JITO_TIP_WALLET,
    configPda,
    tierConfigPda,
  ];
  if (platformFeeWallet) addresses.push(platformFeeWallet);

  const uniqueAddresses = Array.from(
    new Map(addresses.map((a) => [a.toBase58(), a])).values(),
  );

  console.log(`  Cluster:   ${anchorConfig.cluster} (${rpcUrl})`);
  console.log(`  Program:   ${programId.toBase58()}`);
  console.log(`  Authority: ${deployerKeypair.publicKey.toBase58()}`);
  console.log(`  Accounts:  ${uniqueAddresses.length}`);
  for (const a of uniqueAddresses) console.log(`    - ${a.toBase58()}`);

  const existingLut = process.env.LUT_ADDRESS;
  if (existingLut) {
    console.log(`\n🔹 Extending existing LUT ${existingLut}...`);
    const lookupTable = new PublicKey(existingLut);
    const tableInfo = await connection.getAddressLookupTable(lookupTable);
    const existingAddrs = new Set(
      (tableInfo.value?.state.addresses ?? []).map((a) => a.toBase58()),
    );
    const toAdd = uniqueAddresses.filter((a) => !existingAddrs.has(a.toBase58()));
    if (toAdd.length === 0) {
      console.log("   LUT already contains all addresses. Nothing to do.");
    } else {
      const ix = AddressLookupTableProgram.extendLookupTable({
        payer: deployerKeypair.publicKey,
        authority: deployerKeypair.publicKey,
        lookupTable,
        addresses: toAdd,
      });
      const sig = await sendAndConfirm(
        connection,
        new Transaction().add(ix),
        deployerKeypair,
      );
      console.log(`   Extended with ${toAdd.length} addresses. Sig: ${sig}`);
    }
    console.log(`\n✅ LUT_ADDRESS=${existingLut}`);
    return;
  }

  const recentSlot = await connection.getSlot();
  const [createIx, lookupTableAddress] = AddressLookupTableProgram.createLookupTable({
    authority: deployerKeypair.publicKey,
    payer: deployerKeypair.publicKey,
    recentSlot,
  });
  console.log(`\n🔹 Creating LUT at ${lookupTableAddress.toBase58()} (slot ${recentSlot})...`);

  const createSig = await sendAndConfirm(
    connection,
    new Transaction().add(createIx),
    deployerKeypair,
  );
  console.log(`   Created. Sig: ${createSig}`);

  console.log("🔹 Extending LUT with constant accounts...");
  const extendIx = AddressLookupTableProgram.extendLookupTable({
    payer: deployerKeypair.publicKey,
    authority: deployerKeypair.publicKey,
    lookupTable: lookupTableAddress,
    addresses: uniqueAddresses,
  });
  const extendSig = await sendAndConfirm(
    connection,
    new Transaction().add(extendIx),
    deployerKeypair,
  );
  console.log(`   Extended. Sig: ${extendSig}`);

  console.log("\n✅ GLOBAL LOOKUP TABLE READY");
  console.log(`   LUT_ADDRESS=${lookupTableAddress.toBase58()}`);
  console.log("   Wire it into the frontend: VITE_GLOBAL_LOOKUP_TABLE_ADDRESS=<address>");
  console.log("═".repeat(50));
}

main().catch((err) => {
  console.error("\n❌ Failed:", err.message);
  process.exit(1);
});
