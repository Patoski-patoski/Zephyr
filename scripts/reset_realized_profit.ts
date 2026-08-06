#!/usr/bin/env npx tsx
/**
 * Migration script: Reset total_realized_profit for all master and copier vaults.
 *
 * The on-chain `calculate_pnl` was missing PRICE_PRECISION division, producing
 * values 1,000,000x too large. This script calls the new `resetMasterRealizedProfit`
 * and `resetCopierRealizedProfit` instructions to zero out the inflated values.
 *
 * Usage:
 *   EXECUTOR_PRIVATE_KEY=<base58> SOLANA_RPC_URL=<url> npx tsx scripts/reset_realized_profit.ts [--dry-run]
 */

import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { Program, AnchorProvider, Wallet } from "@coral-xyz/anchor";
import bs58 from "bs58";
import { IDL } from "../packages/zephyr-program/src/index";
import type { Zephyr } from "../packages/zephyr-program/src/types/zephyr";

const PROGRAM_ID = new PublicKey("ZEPHafbzipEd2vkoXTGerce6h6qfQLRB17apsZ7P5tk");
const GOVERNANCE_CONFIG_SEED = Buffer.from("governance_config");

async function main() {
  const dryRun = process.argv.includes("--dry-run");

  const rpcUrl = process.env.SOLANA_RPC_URL;
  const executorKey = process.env.EXECUTOR_PRIVATE_KEY;
  if (!rpcUrl || !executorKey) {
    console.error("Required env vars: SOLANA_RPC_URL, EXECUTOR_PRIVATE_KEY");
    process.exit(1);
  }

  const connection = new Connection(rpcUrl, "confirmed");
  const keypair = Keypair.fromSecretKey(bs58.decode(executorKey));
  const wallet = new Wallet(keypair);
  const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
  const program = new Program<Zephyr>(IDL as Zephyr, provider);

  // Derive governance config PDA
  const [governanceConfigPda] = PublicKey.findProgramAddressSync(
    [GOVERNANCE_CONFIG_SEED],
    PROGRAM_ID,
  );

  console.log(`Executor: ${keypair.publicKey.toBase58()}`);
  console.log(`Governance config PDA: ${governanceConfigPda.toBase58()}`);
  console.log(`Mode: ${dryRun ? "DRY RUN (no transactions)" : "LIVE"}\n`);

  // Fetch all master vault accounts from chain
  console.log("Fetching master vault accounts from Solana...");
  const masterVaults = await program.account.masterExecutionVault.all();
  console.log(`Found ${masterVaults.length} master vault(s)\n`);

  let masterSuccess = 0;
  let masterSkipped = 0;
  let masterFailed = 0;

  for (const vault of masterVaults) {
    const pda = vault.publicKey.toBase58();
    const profit = vault.account.totalRealizedProfit.toNumber();

    if (profit === 0) {
      console.log(`  SKIP ${pda.slice(0, 12)}... (already 0)`);
      masterSkipped++;
      continue;
    }

    console.log(`  RESET ${pda.slice(0, 12)}... totalRealizedProfit: ${profit}`);

    if (dryRun) {
      masterSuccess++;
      continue;
    }

    try {
      const tx = await program.methods
        .resetMasterRealizedProfit()
        .accountsPartial({
          admin: keypair.publicKey,
          governanceConfig: governanceConfigPda,
          masterVault: vault.publicKey,
        })
        .signers([keypair])
        .rpc({ commitment: "confirmed" });

      console.log(`    ✓ ${tx}`);
      masterSuccess++;
    } catch (err: any) {
      console.error(`    ✗ ${err.message}`);
      masterFailed++;
    }

    // Small delay to avoid rate limits
    await new Promise((r) => setTimeout(r, 500));
  }

  // Fetch all copier vault accounts from chain
  console.log("\nFetching copier vault accounts from Solana...");
  const copierVaults = await program.account.copierVault.all();
  console.log(`Found ${copierVaults.length} copier vault(s)\n`);

  let copierSuccess = 0;
  let copierSkipped = 0;
  let copierFailed = 0;

  for (const vault of copierVaults) {
    const pda = vault.publicKey.toBase58();
    const profit = vault.account.totalRealizedProfit.toNumber();

    if (profit === 0) {
      console.log(`  SKIP ${pda.slice(0, 12)}... (already 0)`);
      copierSkipped++;
      continue;
    }

    console.log(`  RESET ${pda.slice(0, 12)}... totalRealizedProfit: ${profit}`);

    if (dryRun) {
      copierSuccess++;
      continue;
    }

    try {
      const tx = await program.methods
        .resetCopierRealizedProfit()
        .accountsPartial({
          admin: keypair.publicKey,
          governanceConfig: governanceConfigPda,
          copierVault: vault.publicKey,
        })
        .signers([keypair])
        .rpc({ commitment: "confirmed" });

      console.log(`    ✓ ${tx}`);
      copierSuccess++;
    } catch (err: any) {
      console.error(`    ✗ ${err.message}`);
      copierFailed++;
    }

    await new Promise((r) => setTimeout(r, 500));
  }

  console.log("\n=== Summary ===");
  console.log(`Master vaults: ${masterSuccess} reset, ${masterSkipped} skipped, ${masterFailed} failed`);
  console.log(`Copier vaults: ${copierSuccess} reset, ${copierSkipped} skipped, ${copierFailed} failed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
