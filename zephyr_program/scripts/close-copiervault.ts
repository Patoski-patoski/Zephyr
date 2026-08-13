import { Connection, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";

const fs = require('fs');
const IDL = require('./target/idl/zephyr.json'); // path from repo

const keypair = JSON.parse(fs.readFileSync('/path/to/copier-keypair.json'));
const kp = require('@solana/web3.js').Keypair.fromSecretKey(new Uint8Array(keypair));
const provider = new AnchorProvider(new Connection('https://api.mainnet-beta.solana.com','confirmed'), new Wallet(kp));
const program = new Program(IDL, IDL.address, provider);

await program.methods .closeCopierVault() .accounts({
    copier: kp.publicKey,
    copierVault: new PublicKey('7Fwa8Yju7DiJLbHAvytWwacwwed5VSuMUbU4MLJ7n1wh'),
    masterVault: new PublicKey('EtdJ7jbGR2LJLcgkFV7uJreq474nc3LJ1Mg3kCW8LNbY'), }) .rpc();