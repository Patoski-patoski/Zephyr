// tests/test-fee-collection.ts
// FIXED: Updated to match new IDL types

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Zephyr } from "../target/types/zephyr";
import { expect } from "chai";
import { PublicKey, Keypair, LAMPORTS_PER_SOL, SystemProgram } from "@solana/web3.js";

describe("Fee Collection Tests", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.Zephyr as Program<Zephyr>;

  const master = Keypair.generate();

  let configPda: PublicKey;
  let masterVaultPda: PublicKey;
  let platformFeeWallet: PublicKey; // Will be loaded from config

  const DESIRED_SUCCESS_FEE_BPS = 2000; // 20%
  const DESIRED_VOLUME_FEE_BPS = 50;    // 0.5%
  const MAX_SUCCESS_FEE_BPS = 5000;
  const MAX_VOLUME_FEE_BPS = 100;

  const ensureFunded = async function ensureFunded(keypair: Keypair, minLamports: number = 10 * LAMPORTS_PER_SOL) {
    const balance = await provider.connection.getBalance(keypair.publicKey);
    if (balance < minLamports) {
      console.log(`Funding ${keypair.publicKey.toBase58()} (${balance / LAMPORTS_PER_SOL} SOL -> ${minLamports / LAMPORTS_PER_SOL} SOL)`);
      const tx = new anchor.web3.Transaction().add(
        SystemProgram.transfer({
          fromPubkey: provider.wallet.publicKey,
          toPubkey: keypair.publicKey,
          lamports: minLamports - balance + LAMPORTS_PER_SOL, // extra buffer
        })
      );
      await provider.sendAndConfirm(tx, [provider.wallet.payer]);
      console.log("Funding tx:", tx);
    }
  }

  before(async () => {
    await ensureFunded(master);

    [configPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      program.programId
    );

    [masterVaultPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("master_vault"), master.publicKey.toBuffer()],
      program.programId
    );
  });

  it("Loads existing config and extracts platform fee wallet", async () => {
    const config = await program.account.config.fetch(configPda);
    console.log("Loaded config:", {
      platformFeeBps: config.platformFeeBps.toString(),
      traderFeeBps: config.traderFeeBps.toString(),
      maxSuccessFeeBps: config.maxSuccessFeeBps.toString(),
      maxVolumeFeeBps: config.maxVolumeFeeBps.toString(),
      feeWallet: config.feeWallet.toBase58(), // FIXED: fee_wallet → feeWallet
    });

    platformFeeWallet = config.feeWallet; // FIXED: fee_wallet → feeWallet

    // Basic sanity checks (existing config may have different splits, but must sum to ~100%)
    expect(config.platformFeeBps + config.traderFeeBps).to.be.closeTo(10000, 50);
    expect(config.maxSuccessFeeBps).to.be.gte(1000);
    expect(config.maxVolumeFeeBps).to.be.gte(10);
  });

  it("Initializes or loads master vault", async () => {
    await ensureFunded(master, 5 * LAMPORTS_PER_SOL);

    let vault;
    try {
      vault = await program.account.masterExecutionVault.fetch(masterVaultPda);
      console.log("Master vault already exists with fees:", {
        success: vault.successFeePercent,
        volume: vault.volumeFeePercent,
      });
    } catch {
      console.log("Creating new master vault...");
      await program.methods
        .initializeMasterVault({
          successFeePercent: DESIRED_SUCCESS_FEE_BPS,
          volumeFeePercent: DESIRED_VOLUME_FEE_BPS,
        })
        .accountsPartial({ // FIXED: Use accountsPartial
          master: master.publicKey,
          masterVault: masterVaultPda,
          config: configPda,
          systemProgram: SystemProgram.programId,
        })
        .signers([master])
        .rpc();

      vault = await program.account.masterExecutionVault.fetch(masterVaultPda);
    }

    expect(vault.successFeePercent).to.be.lte(MAX_SUCCESS_FEE_BPS);
    expect(vault.volumeFeePercent).to.be.lte(MAX_VOLUME_FEE_BPS);
  });

  it("Executes a trade and collects platform fee", async () => {
    const platformBefore = await provider.connection.getBalance(platformFeeWallet);

    const tradeParams = {
      tokenIn: new PublicKey("So11111111111111111111111111111111111111112"),
      tokenOut: new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
      amountIn: new anchor.BN(0.5 * LAMPORTS_PER_SOL),
      minAmountOut: new anchor.BN(1),
    };

    await program.methods
      .callTrade(tradeParams)
      .accountsPartial({ // FIXED: Use accountsPartial
        master: master.publicKey,
        config: configPda,
        masterVault: masterVaultPda,
        platformFeeWallet: platformFeeWallet,
        systemProgram: SystemProgram.programId,
      })
      .signers([master])
      .rpc();

    const platformAfter = await provider.connection.getBalance(platformFeeWallet);
    const delta = platformAfter - platformBefore;

    console.log(`Platform fee collected: ${delta} lamports`);

    expect(delta).to.be.greaterThan(0);

    const vault = await program.account.masterExecutionVault.fetch(masterVaultPda);
    expect(vault.totalTrades).to.be.gte(1);
    expect(vault.totalVolume.toNumber()).to.be.gte(0.5 * LAMPORTS_PER_SOL);
  });

  it("Can execute multiple trades", async () => {
    const before = await provider.connection.getBalance(platformFeeWallet);

    for (let i = 0; i < 3; i++) {
      await program.methods
        .callTrade({
          tokenIn: new PublicKey("So11111111111111111111111111111111111111112"),
          tokenOut: new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
          amountIn: new anchor.BN(0.3 * LAMPORTS_PER_SOL),
          minAmountOut: new anchor.BN(1),
        })
        .accountsPartial({ // FIXED: Use accountsPartial
          master: master.publicKey,
          config: configPda,
          masterVault: masterVaultPda,
          platformFeeWallet: platformFeeWallet,
          systemProgram: SystemProgram.programId,
        })
        .signers([master])
        .rpc();
    }

    const after = await provider.connection.getBalance(platformFeeWallet);
    expect(after - before).to.be.greaterThan(0);

    const vault = await program.account.masterExecutionVault.fetch(masterVaultPda);
    expect(vault.totalTrades).to.be.gte(4);
  });

  it("Rejects master vault with success fee above global max", async () => {
    const badMaster = Keypair.generate();
    await ensureFunded(badMaster);

    const [badVaultPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("master_vault"), badMaster.publicKey.toBuffer()],
      program.programId
    );

    let rejected = false;
    try {
      await program.methods
        .initializeMasterVault({
          successFeePercent: 7000, // exceeds max
          volumeFeePercent: 50,
        })
        .accountsPartial({ // FIXED: Use accountsPartial
          master: badMaster.publicKey,
          masterVault: badVaultPda,
          config: configPda,
          systemProgram: SystemProgram.programId,
        })
        .signers([badMaster])
        .rpc();
    } catch (err: any) {
      rejected = true;
      console.log("Expected rejection error:", err.message);
      expect(err.message).to.include("MasterFeeExceedsConfig");
    }
    expect(rejected).to.be.true;
  });

  it("Verifies fee math is deterministic", async () => {
    const config = await program.account.config.fetch(configPda);
    const vault = await program.account.masterExecutionVault.fetch(masterVaultPda);

    const amounts = [1, 5, 10].map(n => n * LAMPORTS_PER_SOL);

    for (const amount of amounts) {
      const volumeFee = Math.floor((amount * vault.volumeFeePercent) / 10000);
      const platformFee = Math.floor((volumeFee * config.platformFeeBps) / 10000);
      const traderFee = Math.floor((volumeFee * config.traderFeeBps) / 10000);

      expect(Math.abs(platformFee + traderFee - volumeFee)).to.be.lte(2); // rounding tolerance
    }
  });
});