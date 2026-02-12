// test-event-detection.ts
// FIXED: Updated to match new IDL types
// Place this in your smart_contract/tests/ directory

import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Zephyr } from "../target/types/zephyr";
import { PublicKey } from "@solana/web3.js";
import { Buffer } from 'buffer';

describe("Event Detection Test", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.Zephyr as Program<Zephyr>;

  it("Should emit and decode VaultCreatedEvent", async () => {
    const master = anchor.web3.Keypair.generate();

    // Airdrop SOL to master
    const airdropSig = await provider.connection.requestAirdrop(
      master.publicKey,
      2 * anchor.web3.LAMPORTS_PER_SOL
    );
    await provider.connection.confirmTransaction(airdropSig);

    // Derive config PDA
    const [configPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("config")],
      program.programId
    );

    // Ensure config exists
    try {
      await program.account.config.fetch(configPda);
    } catch (error) {
      console.log("Config doesn't exist. Please run test-fee-config.ts first.");
      throw new Error("Config PDA not initialized. Run: anchor test --skip-local-validator -- --grep 'FeeConfig'");
    }

    const feeConfig = {
      successFeePercent: 200, // 2%
      volumeFeePercent: 100,  // 1%
    };

    console.log("🚀 Creating master vault...");

    const tx = await program.methods
      .initializeMasterVault(feeConfig)
      .accountsPartial({ // FIXED: Use accountsPartial
        master: master.publicKey,
        config: configPda, // FIXED: Add config
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([master])
      .rpc();

    console.log("✅ Transaction:", tx);

    // Wait for confirmation
    await provider.connection.confirmTransaction(tx, "confirmed");

    // Fetch transaction details
    const txDetails = await provider.connection.getParsedTransaction(tx, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });

    if (!txDetails) {
      throw new Error("Transaction not found!");
    }

    console.log("\n📋 Transaction Logs:");
    console.log("==================");
    
    let foundEvent = false;
    let decodedEvent = null;

    txDetails.meta?.logMessages?.forEach((log, i) => {
      console.log(`${i}: ${log}`);

      // Try to decode events
      if (log.startsWith("Program data: ")) {
        const eventDataB64 = log.substring("Program data: ".length);
        try {
          const eventDataBuffer = Buffer.from(eventDataB64, 'base64');
          const event = program.coder.events.decode(eventDataBuffer);
          
          if (event) {
            foundEvent = true;
            decodedEvent = event;
            console.log("\n🎯 EVENT DECODED!");
            console.log("==================");
            console.log("Event Name:", event.name);
            console.log("Event Data:", event.data);
            console.log("==================\n");
          }
        } catch (e) {
          // Not all "Program data:" logs are events
        }
      }
    });

    if (!foundEvent) {
      console.log("\n❌ NO EVENTS FOUND!");
      console.log("Possible reasons:");
      console.log("1. Smart contract is not emitting events (missing emit!() in Rust)");
      console.log("2. Events not defined in program (missing #[event] in Rust)");
      console.log("3. IDL not regenerated (run: anchor build)");
      throw new Error("VaultCreatedEvent was not emitted!");
    }

    // Verify it's the correct event
    if (decodedEvent?.name !== "vaultCreatedEvent") {
      throw new Error(`Expected VaultCreatedEvent, got ${decodedEvent?.name}`);
    }

    console.log("✅ SUCCESS! VaultCreatedEvent was emitted and decoded properly.");
    console.log("\nEvent Structure:");
    console.log(JSON.stringify(decodedEvent, null, 2));
  });

  it("Should handle multiple events in one transaction", async () => {
    // If your program emits multiple events, test that here
    console.log("Testing multiple events...");
    
    // Example: Create vault + deposit might emit 2 events
    // VaultCreatedEvent + DepositEvent
    
    // TODO: Implement if applicable
  });
});

// Utility function to extract all events from a transaction
export async function extractEvents(
  connection: anchor.web3.Connection,
  txSignature: string,
  program: Program
): Promise<any[]> {
  const txDetails = await connection.getParsedTransaction(txSignature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });

  if (!txDetails || !txDetails.meta?.logMessages) {
    return [];
  }

  const events: any[] = [];

  for (const log of txDetails.meta.logMessages) {
    if (log.startsWith("Program data: ")) {
      const eventDataB64 = log.substring("Program data: ".length);
      try {
        const eventDataBuffer = Buffer.from(eventDataB64, 'base64');
        const event = program.coder.events.decode(eventDataBuffer);
        if (event) {
          events.push(event);
        }
      } catch (e) {
        // Not all "Program data:" logs are events, ignore parsing errors
      }
    }
  }

  return events;
}

// Run this test with:
// anchor test --skip-local-validator