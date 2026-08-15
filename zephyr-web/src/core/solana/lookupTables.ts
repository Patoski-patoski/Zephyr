// zephyr-web/src/core/solana/lookupTables.ts
//
// Global address lookup table support.
//
// Multi-leg Jupiter routes inside the atomic call_trade transaction carry
// 60+ raw accounts. Even after Jupiter's own LUTs are applied, the constant
// program/system/config accounts remain static keys and push the compiled v0
// message past Solana's hard 1232-byte packet limit (PACKET_DATA_SIZE) — which
// surfaces as "encoding overruns Uint8Array" when the wallet signs.
//
// The shared global LUT (created by zephyr_program/scripts/create-global-lookup-table.ts)
// holds those constant accounts so they resolve to cheap table lookups instead
// of 32-byte static keys. The address can be overridden via
// VITE_GLOBAL_LOOKUP_TABLE_ADDRESS when a new LUT is deployed.

import { AddressLookupTableAccount, Connection, PublicKey } from "@solana/web3.js";

export const GLOBAL_LOOKUP_TABLE_ADDRESS: string =
  import.meta.env.VITE_GLOBAL_LOOKUP_TABLE_ADDRESS ||
  "5mK2jRUKNCy19uDK6QsjYZv9GpcJwUQS68KrgeQLmmZT";

/**
 * Loads the shared global lookup table account, returning null when it is not
 * configured or has not been created on-chain yet (so callers fall back to the
 * previous behaviour instead of failing the whole trade).
 */
export async function getGlobalLookupTableAccount(
  connection: Connection,
): Promise<AddressLookupTableAccount | null> {
  const address = GLOBAL_LOOKUP_TABLE_ADDRESS.trim();
  if (!address) return null;
  try {
    const result = await connection.getAddressLookupTable(new PublicKey(address));
    return result.value;
  } catch (err) {
    console.warn(
      "Failed to load global lookup table; continuing without it.",
      err,
    );
    return null;
  }
}

/**
 * Computes the serialized byte length of a v0 message WITHOUT the 1232-byte
 * packet cap. `MessageV0.serialize()` throws `RangeError: encoding overruns
 * Uint8Array` when the message exceeds PACKET_DATA_SIZE, so callers use this to
 * preflight and produce a friendly error instead.
 *
 * Mirrors @solana/web3.js MessageV0.serialize() accounting.
 */
export function getV0MessageSerializedLength(message: {
  staticAccountKeys: PublicKey[];
  header: { numRequiredSignatures: number };
  addressTableLookups: {
    accountKey: PublicKey;
    writableIndexes: number[];
    readonlyIndexes: number[];
  }[];
  compiledInstructions: {
    programIdIndex: number;
    accountKeyIndexes: number[];
    data: Uint8Array;
  }[];
}): number {
  const lengthOf = (n: number) => (n < 128 ? 1 : n < 16384 ? 2 : 3);

  let instructions = 0;
  for (const ix of message.compiledInstructions) {
    instructions +=
      1 +
      lengthOf(ix.accountKeyIndexes.length) +
      ix.accountKeyIndexes.length +
      lengthOf(ix.data.length) +
      ix.data.length;
  }

  let lookups = 0;
  for (const l of message.addressTableLookups) {
    lookups +=
      32 +
      lengthOf(l.writableIndexes.length) +
      l.writableIndexes.length +
      lengthOf(l.readonlyIndexes.length) +
      l.readonlyIndexes.length;
  }

  return (
    1 + // version prefix
    3 + // header
    lengthOf(message.staticAccountKeys.length) +
    message.staticAccountKeys.length * 32 +
    32 + // recent blockhash
    lengthOf(message.compiledInstructions.length) +
    instructions +
    lengthOf(message.addressTableLookups.length) +
    lookups
  );
}

/** Solana's maximum serialized message size (PACKET_DATA_SIZE) for legacy and v0 transactions. */
export const PACKET_DATA_SIZE = 1280 - 40 - 8;

/**
 * Transaction v1 (SIMD-0296 + SIMD-0385) packet cap. Roughly 3.3x the v0
 * limit, but it applies ONLY to the new transaction v1 format — legacy and v0
 * messages stay capped at PACKET_DATA_SIZE.
 */
export const V1_PACKET_DATA_SIZE = 4096;

export type TransactionFormat = "v0" | "v1";

/** Returns the maximum serialized message size for a given transaction format. */
export function getMaxMessageSize(format: TransactionFormat): number {
  return format === "v1" ? V1_PACKET_DATA_SIZE : PACKET_DATA_SIZE;
}

/**
 * Whether the transaction v1 (SIMD-0385) wire format is enabled for this
 * build. Opt-in via VITE_TRANSACTION_V1=1|true; the flag is a single flip
 * once the installed web3 library ships a v1 message compiler.
 */
export function isTransactionV1Enabled(): boolean {
  const value = import.meta.env.VITE_TRANSACTION_V1;
  return value === "1" || value === "true";
}
