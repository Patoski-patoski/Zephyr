import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Zephyr } from "../target/types/zephyr";
import { assert } from "chai";

describe("zephyr", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.Zephyr as Program<Zephyr>

  it("Creates and then updates a note", async () => {
    // Find the PDA
    const [notePda] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from('note'), provider.wallet.publicKey.toBuffer()],
      program.programId
    );

    // CReate
    await program.methods.createNote("Hello Solana").accounts({
      user: provider.wallet.publicKey,
    }).rpc();

    let account = await program.account.note.fetch(notePda);
    console.log("Initial Content:", account.content);

    // 2. Update (Resizing the account automatically)
    await program.methods.updateNote("this is a much longer note that requires more space!").accounts({
      user: provider.wallet.publicKey,
    }).rpc();

    account = await program.account.note.fetch(notePda);
    console.log("Updated Content:", account.content);
  });
});