#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { Connection, PublicKey } = require('@solana/web3.js');

(async function(){
  try{
    const IDL_PATH = path.join(__dirname, '..', 'target', 'idl', 'zephyr.json');
    if(!fs.existsSync(IDL_PATH)){
      console.error('IDL not found at', IDL_PATH);
      process.exit(2);
    }
    const idl = JSON.parse(fs.readFileSync(IDL_PATH,'utf8'));
    const programId = new PublicKey(idl.address);

    // Derive config PDA
    const [configPda] = await PublicKey.findProgramAddress([Buffer.from('config')], programId);

    const rpc = 'https://api.mainnet-beta.solana.com';
    const conn = new Connection(rpc, 'confirmed');

    console.log('Program ID:', programId.toBase58());
    console.log('Config PDA:', configPda.toBase58());

    const acct = await conn.getAccountInfo(configPda);
    if(!acct){
      console.error('No account found at Config PDA on mainnet');
      process.exit(3);
    }

    const data = acct.data; // Buffer
    // Anchor discriminator 8 bytes
    // Offsets (after discriminator):
    // 8: platform_fee_bps (u16)
    //10: trader_fee_bps (u16)
    //12: max_success_fee_bps (u16)
    //14: max_volume_fee_bps (u16)
    //16: fee_wallet (32)
    //48: authority (32)
    //80: bump (u8)
    //81: admin (32)
    //113: atomic_threshold (u16)
    //115: slot_grace_window (u8)
    //116: protocol_version (u8)
    //117: trusted_executor (32)

    function readU16LE(offset){ return data.readUInt16LE(offset); }
    function readU8(offset){ return data.readUInt8(offset); }
    function readPubkey(offset){ return new PublicKey(data.slice(offset, offset+32)).toBase58(); }

    const cfg = {
      platform_fee_bps: readU16LE(8),
      trader_fee_bps: readU16LE(10),
      max_success_fee_bps: readU16LE(12),
      max_volume_fee_bps: readU16LE(14),
      fee_wallet: readPubkey(16),
      authority: readPubkey(48),
      bump: readU8(80),
      admin: readPubkey(81),
      atomic_threshold: readU16LE(113),
      slot_grace_window: readU8(115),
      protocol_version: readU8(116),
      trusted_executor: readPubkey(117),
      // raw account lamports and owner
      lamports: acct.lamports,
      owner: acct.owner.toBase58(),
    };

    console.log('\nParsed Config JSON:\n');
    console.log(JSON.stringify(cfg, null, 2));
    console.log('\nFee wallet pubkey:', cfg.fee_wallet);
  }catch(e){
    console.error('Error:', e.message);
    console.error(e);
    process.exit(1);
  }
})();
