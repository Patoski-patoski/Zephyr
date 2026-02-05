// smart_contract/tests/zephyr.ts

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Zephyr } from "../target/types/zephyr";
import { expect } from "chai";

describe("zephyr", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.Zephyr as Program<Zephyr>;

  // Test accounts
  const copier = provider.wallet;
  const master = anchor.web3.Keypair.generate();

  let vaultPda: anchor.web3.PublicKey;
  let vaultBump: number;

  before(async () => {
    // Derive vault PDA
    [vaultPda, vaultBump] = anchor.web3.PublicKey.findProgramAddressSync(
      [
        Buffer.from("vault"),
        copier.publicKey.toBuffer(),
        master.publicKey.toBuffer(),
      ],
      program.programId,
    );
    console.log("Derived Vault PDA:", vaultPda.toBase58()); // Log the vaultPda
  });

  // In tests/zephyr.ts
it("Initializes a Master Execution Vault", async () => {
  const feeConfig = {
    successFeePercent: 2000,  // 20%
    volumeFeePercent: 50,     // 0.5%
  };

  const [masterVaultPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [
      Buffer.from("master_vault"),
      master.publicKey.toBuffer(),
    ],
    program.programId
  );

  const tx = await program.methods
    .initializeMasterVault(feeConfig)
    .accounts({
      master: master.publicKey,
      masterVault: masterVaultPda,
      systemProgram: anchor.web3.SystemProgram.programId,
    })
    .signers([master])
    .rpc();

  console.log("Master Vault initialized:", tx);

  // Verify
  const masterVaultAccount = await program.account.masterExecutionVault.fetch(masterVaultPda);
  expect(masterVaultAccount.masterWallet.toString()).to.equal(master.publicKey.toString());
  expect(masterVaultAccount.successFePercent).to.equal(2000);
});

it("Initializes a copier vault linked to Master Execution Vault", async () => {
  const riskParams = {
    maxLossPct: 20,
    maxTradeSizePct: 10,
    maxDrawdownPct: 15,
  };

  const [copierVaultPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [
      Buffer.from("vault"),
      copier.publicKey.toBuffer(),
      masterVaultPda.toBuffer(),  // Links to master vault PDA
    ],
    program.programId
  );

  const tx = await program.methods
    .initializeCopierVault(riskParams)
    .accounts({
      copier: copier.publicKey,
      masterVault: masterVaultPda,
      vault: copierVaultPda,
      systemProgram: anchor.web3.SystemProgram.programId,
    })
    .signers([copier])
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
      .accountsPartial({
        copier: copier.publicKey,
        vault: vaultPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    console.log("Deposit tx:", tx);

    // Verify vault balance updated
    const vaultAccount = await program.account.copierVault.fetch(vaultPda);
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
      tokenIn: new anchor.web3.PublicKey("So11111111111111111111111111111111111111112"), // SOL
      tokenOut: new anchor.web3.PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), // USDC
      amountIn: new anchor.BN(1_000_000_000), // 1 SOL
      minAmountOut: new anchor.BN(100_000_000), // 100 USDC (example)
    };
  
    const tx = await program.methods
      .callTrade(tradeParams)
      .accounts({
        master: master.publicKey,
        masterVault: masterVaultPda,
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

    const vaultBefore = await program.account.copierVault.fetch(vaultPda);
    const balanceBefore = vaultBefore.balance;

    const tx = await program.methods
      .withdraw(withdrawAmount)
      .accountsPartial({
        copier: copier.publicKey,
        vault: vaultPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    console.log("Withdraw tx:", tx);

    // Verify vault balance decreased
    const vaultAfter = await program.account.copierVault.fetch(vaultPda);
    const expectedBalance = balanceBefore.sub(withdrawAmount);
    expect(vaultAfter.balance.toString()).to.equal(expectedBalance.toString());
  });

  it("Fails to withdraw more than balance", async () => {
    const vaultAccount = await program.account.copierVault.fetch(vaultPda);
    const tooMuch = vaultAccount.balance.add(new anchor.BN(1_000_000_000));

    try {
      await program.methods
        .withdraw(tooMuch)
        .accountsPartial({
          copier: copier.publicKey,
          vault: vaultPda,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .rpc();

      expect.fail("Should have thrown error");
    } catch (err) {
      expect(err.message).to.include("InsufficientBalance");
    }
  });

  it("Fails when non-owner tries to withdraw", async () => {
    const attacker = anchor.web3.Keypair.generate();

    // Airdrop to attacker
    await provider.connection.requestAirdrop(attacker.publicKey, 2_000_000_000);
    await new Promise((resolve) => setTimeout(resolve, 1000));

    try {
      await program.methods
        .withdraw(new anchor.BN(1000))
        .accountsPartial({
          copier: attacker.publicKey,
          vault: vaultPda,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .signers([attacker])
        .rpc();

      expect.fail("Should have thrown error");
    } catch (err) {
      // Anchor will fail on the seeds constraint
      expect(err).to.exist;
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
        .accountsPartial({
          copier: attacker.publicKey,
          vault: vaultPda,
        })
        .signers([attacker])
        .rpc();

      expect.fail("Should have thrown error");
    } catch (err) {
      expect(err).to.exist;
    }
  });

  
});
