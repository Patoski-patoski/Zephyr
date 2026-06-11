import { Connection, PublicKey } from "@solana/web3.js";
import { AnchorProvider, Program, Wallet } from "@coral-xyz/anchor";
import * as fs from "fs";
import * as path from "path";

const PROGRAM_DIR = "/Users/mac/projects/zephyr/zephyr_program";
const IDL_PATH = path.join(PROGRAM_DIR, "target/idl/zephyr.json");

async function main() {
    const IDL = JSON.parse(fs.readFileSync(IDL_PATH, "utf8"));
    const programId = new PublicKey(IDL.address);
    // Try localnet first, then devnet
    const urls = ["http://127.0.0.1:8899", "https://api.devnet.solana.com"];
    
    for (const url of urls) {
        try {
            const connection = new Connection(url, "confirmed");
            const [riskPda] = PublicKey.findProgramAddressSync([Buffer.from("risk_config")], programId);
            
            const accountInfo = await connection.getAccountInfo(riskPda);
            if (accountInfo) {
                console.log(`Connected to ${url}`);
                const provider = new AnchorProvider(connection, {} as any, {});
                const program = new Program(IDL, provider);
                const riskConfig = await program.account.riskConfig.fetch(riskPda);
                console.log("RiskConfig:", JSON.stringify(riskConfig, (key, value) => 
                    typeof value === 'bigint' ? value.toString() : value, 2));
                return;
            }
        } catch (e) {
            // ignore
        }
    }
    console.log("Could not find RiskConfig on localnet or devnet.");
}

main();
