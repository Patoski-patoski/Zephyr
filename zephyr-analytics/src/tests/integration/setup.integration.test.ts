// backend/tests/integration/helpers/setup.ts
//
// Shared fixtures for backend integration tests.
//
// Provides:
//   - A configured Anchor Program<Zephyr> pointing at localnet
//   - Deterministic keypairs (authority, master, copier) with funded wallets
//   - All PDA addresses derived with the same seeds as the smart contract
//   - airdropIfNeeded() helper so individual tests don't have to manage SOL

import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
} from "@solana/web3.js";
import { AnchorProvider, Program, Wallet, BN } from "@coral-xyz/anchor";
import { IDL, Zephyr } from "@zephyr/program";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "Integration Setup" });

// ─── Environment ─────────────────────────────────────────────────────────────
//
// Required env vars (set in .env.test or via the test:integration script):
//   SOLANA_RPC_URL   = http://127.0.0.1:8899   (localnet)
//   PROGRAM_ID       = <deployed localnet program id>
//   TEST_DATABASE_URL = postgresql://...zephyr_test

const RPC_URL = process.env.SOLANA_RPC_URL ?? "http://127.0.0.1:8899";
const PROGRAM_ID = new PublicKey(
  process.env.PROGRAM_ID ?? "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu",
);

// ─── Deterministic keypairs ───────────────────────────────────────────────────
//
// Using fromSeed(fill(n)) gives stable addresses across runs.
// These are only used on localnet — never on devnet or mainnet.

export const authority = Keypair.fromSeed(new Uint8Array(32).fill(10));
export const master = Keypair.fromSeed(new Uint8Array(32).fill(11));
export const copier = Keypair.fromSeed(new Uint8Array(32).fill(12));
export const admin = authority; // authority doubles as admin in tests

// ─── Connection + provider ────────────────────────────────────────────────────

export const connection = new Connection(RPC_URL, "confirmed");

/** Provider signed by `authority` — used for permissioned instructions */
export function makeProvider(signer: Keypair) {
  return new AnchorProvider(connection, new Wallet(signer), {
    commitment: "confirmed",
    preflightCommitment: "confirmed",
  });
}

export const provider = makeProvider(authority);

/** Anchor Program instance — authority is fee payer */
export const program = new Program<Zephyr>(IDL as any, makeProvider(authority));

/** Program instance signed by `master` */
export const programAsMaster = new Program<Zephyr>(
  IDL as any,
  makeProvider(master),
);

/** Program instance signed by `copier` */
export const programAsCopier = new Program<Zephyr>(
  IDL as any,
  makeProvider(copier),
);

// ─── PDA derivation ───────────────────────────────────────────────────────────
//
// Seeds must match exactly what initialize_tier_config.rs / initialize_master_vault.rs
// etc. use. These are the same seeds used in the smart contract tests.

export const [configPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("config")],
  PROGRAM_ID,
);
export const [riskConfigPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("risk_config")],
  PROGRAM_ID,
);

export const [tierConfigPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("tier_config")],
  PROGRAM_ID,
);

export const [masterVaultPda] = PublicKey.findProgramAddressSync(
  [Buffer.from("master_vault"), master.publicKey.toBuffer()],
  PROGRAM_ID,
);

export const [copierVaultPda] = PublicKey.findProgramAddressSync(
  [
    Buffer.from("vault"),
    copier.publicKey.toBuffer(),
    masterVaultPda.toBuffer(),
  ],
  PROGRAM_ID,
);

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MIN_BALANCE = 2 * LAMPORTS_PER_SOL;

/**
 * Airdrop SOL to a keypair if its balance is below MIN_BALANCE.
 * Safe to call multiple times — skips if already funded.
 */
export async function airdropIfNeeded(kp: Keypair): Promise<void> {
  const balance = await connection.getBalance(kp.publicKey);
  if (balance >= MIN_BALANCE) return;

  const sig = await connection.requestAirdrop(
    kp.publicKey,
    5 * LAMPORTS_PER_SOL,
  );

  // More robust confirmation for localnet
  const latestBlockhash = await connection.getLatestBlockhash();
  await connection.confirmTransaction(
    {
      signature: sig,
      blockhash: latestBlockhash.blockhash,
      lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
    },
    "confirmed",
  );
}

/**
 * Airdrop to all test keypairs. Call once in the top-level before() hook.
 */
export async function fundAllKeypairs(): Promise<void> {
  await Promise.all([
    airdropIfNeeded(authority),
    airdropIfNeeded(master),
    airdropIfNeeded(copier),
  ]);
  await initializeGlobalState();
}

/**
 * Initialize Config and RiskConfig on-chain.
 */
async function initializeGlobalState(): Promise<void> {
  // Initialize Config
  try {
    await program.methods
      .initializeConfig(
        5000, // platform_fee_bps
        5000, // trader_fee_bps
        5000, // max_success_fee_bps
        5000, // max_volume_fee_bps
        authority.publicKey, // fee_wallet
        authority.publicKey, // admin
        25, // atomic_threshold
        4, // slot_grace_window
        1, // protocol_version
      )
      .accountsPartial({
        authority: authority.publicKey,
        config: configPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  } catch (err: any) {
    if (!err.message.includes("already in use"))
      log.error(`Config init failed: ${err.message}`, { error: err });
  }

  // Initialize RiskConfig
  try {
    await program.methods
      .initializeRiskConfig(
        80, // max_drawdown_cap_pct
        100, // max_trade_size_cap_pct
        1000, // max_daily_loss_bps_cap
        1000, // max_stop_loss_bps_cap
        10, // min_stop_loss_pct
        new BN(100_000_000), // min_vault_deposit_lamports (0.1 SOL)
        authority.publicKey, // admin
      )
      .accountsPartial({
        authority: authority.publicKey,
        riskConfig: riskConfigPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  } catch (err: any) {
    if (!err.message.includes("already in use"))
      log.error(`RiskConfig init failed: ${err.message}`, { error: err });
  }

  // Initialize Master Vault
  try {
    await programAsMaster.methods
      .initializeMasterVault(
        2000, // successFeeBps
        50, // volumeFeeBps
        500, // take_profit_trigger_bps
        100, // take_profit_sell_bps
      )
      .accountsPartial({
        master: master.publicKey,
        masterVault: masterVaultPda,
        config: configPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  } catch (err: any) {
    if (!err.message.includes("already in use"))
      log.error(`MasterVault init failed: ${err.message}`, { error: err });
  }
}

/**
 * Fetch a master vault account from chain. Throws if not found.
 */
export async function fetchMasterVault() {
  return program.account.masterExecutionVault.fetch(masterVaultPda);
}

/**
 * Fetch a copier vault account from chain. Throws if not found.
 */
export async function fetchCopierVault() {
  return program.account.copierVault.fetch(copierVaultPda);
}

/**
 * Fetch the TierConfig PDA from chain.
 */
export async function fetchTierConfig() {
  return (program.account as any).tierConfig.fetch(tierConfigPda);
}

export { SystemProgram, BN, LAMPORTS_PER_SOL, PublicKey };
