// smart_contract/tests/zephyr.ts
// FIXED: Updated to match new IDL types

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Zephyr } from "../target/types/zephyr";
import { expect } from "chai";
import { PublicKey, Keypair } from "@solana/web3.js";

describe("zephyr", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.Zephyr as Program<Zephyr>;

  // Test accounts
  const master = anchor.web3.Keypair.generate();
  const copier = provider.wallet;

  let masterVaultPda: PublicKey;
  let copierVaultPda: PublicKey;
  let configPda: PublicKey;

  before(async () => {
    // Airdrop to master
    await provider.connection.requestAirdrop(master.publicKey, 10_000_000_000); // 10 SOL for master
    await new Promise((resolve) => setTimeout(resolve, 1000)); // Wait for airdrop confirmation

    // Derive config PDA
    [configPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      program.programId
    );

    // Initialize Config PDA if it doesn't already exist
    try {
      await program.account.config.fetch(configPda);
      console.log("Config account already initialized.");
    } catch (error) {
      if (error instanceof Error && error.message.includes("Account does not exist")) {
        console.log("Initializing config account...");
        
        // Create a fee wallet for the config
        const feeWallet = Keypair.generate();
        
        await program.methods
          .initializeConfig(
            2000,  // platformFeeBps
            8000,  // traderFeeBps
            5000,  // maxSuccessFeeBps
            100,   // maxVolumeFeeBps
            100,   // maxRiskPct
            feeWallet.publicKey,  // feeWallet
            provider.wallet.publicKey  // authority
          )
          .accountsPartial({
            authority: provider.wallet.publicKey, // FIXED: Use authority instead of admin
            config: configPda,
            systemProgram: anchor.web3.SystemProgram.programId,
          })
          .rpc();
        console.log("Config account initialized.");
      } else {
        throw error; // Re-throw other errors
      }
    }

    // Derive master vault PDA
    [masterVaultPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("master_vault"),
        master.publicKey.toBuffer(),
      ],
      program.programId
    );

    // Derive copier vault PDA
    [copierVaultPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("vault"),
        copier.publicKey.toBuffer(),
        masterVaultPda.toBuffer(),
      ],
      program.programId,
    );
    console.log("Derived Copier Vault PDA:", copierVaultPda.toBase58());
  });

  it("Initializes a Master Execution Vault", async () => {
    const config = {
      successFeePercent: 2000,  // 20%
      volumeFeePercent: 50,  // 0.5%
      maxSuccessFeeBps: 120,
      maxRiskPct: 230,
      maxVolumeFeeBps: 21

    };

    const tx = await program.methods
      .initializeMasterVault({
        feeWallet: au
      })
      .accountsPartial({ // FIXED: Use accountsPartial
        master: master.publicKey,
        masterVault: masterVaultPda,
        config: configPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([master])
      .rpc();

    console.log("Master Vault initialized:", tx);

    // Verify
    const masterVaultAccount = await program.account.masterExecutionVault.fetch(masterVaultPda);
    console.log("Fetched masterVaultAccount:", masterVaultAccount);
    expect(masterVaultAccount.masterWallet.toString()).to.equal(master.publicKey.toString());
    expect(masterVaultAccount.successFeePercent).to.equal(2000);
  });

  it("Initializes a copier vault linked to Master Execution Vault", async () => {
    const riskParams = {
      maxLossPct: 20,
      maxTradeSizePct: 10,
      maxDrawdownPct: 15,
    };

    const [copierVaultPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("vault"),
        copier.publicKey.toBuffer(),
        masterVaultPda.toBuffer(),  // Links to master vault PDA
      ],
      program.programId
    );

    const tx = await program.methods
      .initializeCopierVault(riskParams)
      .accountsPartial({ // FIXED: Use accountsPartial
        copier: copier.publicKey,
        masterWallet: master.publicKey,
        masterVault: masterVaultPda,
        copierVault: copierVaultPda,
        config: configPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([copier.payer])
      .rpc();

    console.log("Copier Vault initialized:", tx);

    // Verify
    const vaultAccount = await program.account.copierVault.fetch(copierVaultPda);
    expect(vaultAccount.masterVault.toString()).to.equal(masterVaultPda.toString());
  });

  it("Deposits SOL into vault", async () => {
    const depositAmount = new anchor.BN(1_000_000_000); // 1 SOL

    const tx = await program.methods
      .deposit(depositAmount)
      .accountsPartial({ // FIXED: Use accountsPartial
        copier: copier.publicKey,
        vault: copierVaultPda,
        config: configPda, // FIXED: Add config
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();
    console.log("Deposit tx:", tx);

    // Verify vault balance updated
    const vaultAccount = await program.account.copierVault.fetch(copierVaultPda);
    expect(vaultAccount.balance.toString()).to.equal(depositAmount.toString());
    expect(vaultAccount.totalDeposited.toString()).to.equal(
      depositAmount.toString(),
    );
    expect(vaultAccount.stats.peakBalance.toString()).to.equal(
      depositAmount.toString(),
    );
  });

  it("Master calls trade through Master Execution Vault", async () => {
    const tradeParams = {
      tokenIn: new PublicKey("So11111111111111111111111111111111111111112"), // SOL
      tokenOut: new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), // USDC
      amountIn: new anchor.BN(1_000_000_000), // 1 SOL
      minAmountOut: new anchor.BN(100_000_000), // 100 USDC (example)
    };

    // Get platform fee wallet from config
    const config = await program.account.config.fetch(configPda);
    const platformFeeWallet = config.feeWallet; // FIXED: fee_wallet → feeWallet
  
    const tx = await program.methods
      .callTrade(tradeParams)
      .accountsPartial({ // FIXED: Use accountsPartial and add missing accounts
        master: master.publicKey,
        config: configPda,
        masterVault: masterVaultPda,
        platformFeeWallet: platformFeeWallet, // FIXED: Add platformFeeWallet
        systemProgram: anchor.web3.SystemProgram.programId, // FIXED: Add systemProgram
      })
      .signers([master])
      .rpc();
  
    console.log("Trade called:", tx);
  
    // Verify event was emitted (check transaction logs)
    const vaultAccount = await program.account.masterExecutionVault.fetch(masterVaultPda);
    expect(vaultAccount.totalTrades).to.equal(1);
  });

  it("Withdraws SOL from vault", async () => {
    const withdrawAmount = new anchor.BN(500_000_000); // 0.5 SOL

    const vaultBefore = await program.account.copierVault.fetch(copierVaultPda);
    const balanceBefore = vaultBefore.balance;

    const tx = await program.methods
      .withdraw(withdrawAmount)
      .accountsPartial({ // FIXED: Use accountsPartial
        copier: copier.publicKey,
        vault: copierVaultPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    console.log("Withdraw tx:", tx);

    // Verify vault balance decreased
    const vaultAfter = await program.account.copierVault.fetch(copierVaultPda);
    const expectedBalance = balanceBefore.sub(withdrawAmount);
    expect(vaultAfter.balance.toString()).to.equal(expectedBalance.toString());
  });

  it("Fails to withdraw more than balance", async () => {
    const vaultAccount = await program.account.copierVault.fetch(copierVaultPda);
    const tooMuch = vaultAccount.balance.add(new anchor.BN(1_000_000_000));

    try {
      await program.methods
        .withdraw(tooMuch)
        .accountsPartial({ // FIXED: Use accountsPartial
          copier: copier.publicKey,
          vault: copierVaultPda,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .rpc();

      expect.fail("Should have thrown error");
    } catch (error) {
      let err = error as Error;
      expect(err.message).to.include("InsufficientBalance");
    }
  });

  // Temporarily skip this test on devnet (rate limit issues)
  it.skip("Fails when non-owner tries to withdraw", async () => {
    const attacker = anchor.web3.Keypair.generate();

    await provider.connection.requestAirdrop(attacker.publicKey, 2_000_000_000);
    await new Promise((resolve) => setTimeout(resolve, 1000));

    try {
      await program.methods
        .withdraw(new anchor.BN(1000))
        .accountsPartial({ // FIXED: Use accountsPartial
          copier: attacker.publicKey,
          vault: copierVaultPda,
          systemProgram: anchor.web3.SystemProgram.programId, // FIXED: Add systemProgram
        })
        .signers([attacker])
        .rpc();

      expect.fail("Should have thrown error");
    } catch (err) {
      expect(err).to.exist;
    }
  });
});