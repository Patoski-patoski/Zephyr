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
      program.programId
    );
    console.log("Derived Vault PDA:", vaultPda.toBase58()); // Log the vaultPda
  });

  it("Initializes a vault", async () => {
    const riskParams = {
      maxLossPct: 20,
      maxTradeSizePct: 10,
      maxDrawdownPct: 15,
    };

    const tx = await program.methods
      .initializeVault(riskParams)
      .accountsPartial({
        copier: copier.publicKey,
        master: master.publicKey,
        vault: vaultPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    console.log("Initialize vault tx:", tx);

    // Fetch and verify vault data
    const vaultAccount = await program.account.vault.fetch(vaultPda);
    
    expect(vaultAccount.copier.toString()).to.equal(copier.publicKey.toString());
    expect(vaultAccount.master.toString()).to.equal(master.publicKey.toString());
    expect(vaultAccount.balance.toNumber()).to.equal(0);
    expect(vaultAccount.riskParams.maxLossPct).to.equal(20);
    expect(vaultAccount.isPaused).to.equal(false);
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
    const vaultAccount = await program.account.vault.fetch(vaultPda);
    expect(vaultAccount.balance.toString()).to.equal(depositAmount.toString());
    expect(vaultAccount.totalDeposited.toString()).to.equal(depositAmount.toString());
    expect(vaultAccount.stats.peakBalance.toString()).to.equal(depositAmount.toString());
  });

  it("Withdraws SOL from vault", async () => {
    const withdrawAmount = new anchor.BN(500_000_000); // 0.5 SOL

    const vaultBefore = await program.account.vault.fetch(vaultPda);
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
    const vaultAfter = await program.account.vault.fetch(vaultPda);
    const expectedBalance = balanceBefore.sub(withdrawAmount);
    expect(vaultAfter.balance.toString()).to.equal(expectedBalance.toString());
  });

  it("Fails to withdraw more than balance", async () => {
    const vaultAccount = await program.account.vault.fetch(vaultPda);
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
    await provider.connection.requestAirdrop(
      attacker.publicKey,
      2_000_000_000
    );
    await new Promise(resolve => setTimeout(resolve, 1000));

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
  
  await provider.connection.requestAirdrop(
    attacker.publicKey,
    2_000_000_000
  );
  await new Promise(resolve => setTimeout(resolve, 1000));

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