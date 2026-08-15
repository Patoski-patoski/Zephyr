// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  Keypair,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  SystemProgram,
  ComputeBudgetProgram,
  AddressLookupTableAccount,
} from "@solana/web3.js";
import {
  getV0MessageSerializedLength,
  PACKET_DATA_SIZE,
  V1_PACKET_DATA_SIZE,
  getMaxMessageSize,
  isTransactionV1Enabled,
} from "./lookupTables";

describe("transaction format message caps", () => {
  it("keeps legacy/v0 at the 1232-byte packet cap", () => {
    expect(PACKET_DATA_SIZE).toBe(1280 - 40 - 8);
    expect(getMaxMessageSize("v0")).toBe(PACKET_DATA_SIZE);
  });

  it("lifts the cap to 4096 bytes for the v1 format", () => {
    expect(V1_PACKET_DATA_SIZE).toBe(4096);
    expect(getMaxMessageSize("v1")).toBe(V1_PACKET_DATA_SIZE);
    expect(V1_PACKET_DATA_SIZE).toBeGreaterThan(PACKET_DATA_SIZE * 3);
  });
});

describe("isTransactionV1Enabled", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is disabled unless the env flag is truthy", () => {
    vi.stubEnv("VITE_TRANSACTION_V1", undefined);
    expect(isTransactionV1Enabled()).toBe(false);
  });

  it("enables on '1' and 'true'", () => {
    vi.stubEnv("VITE_TRANSACTION_V1", "1");
    expect(isTransactionV1Enabled()).toBe(true);
    vi.stubEnv("VITE_TRANSACTION_V1", "true");
    expect(isTransactionV1Enabled()).toBe(true);
  });
});

function makeLookupTable(addresses: PublicKey[]): AddressLookupTableAccount {
  return new AddressLookupTableAccount({
    key: Keypair.generate().publicKey,
    state: {
      deactivationSlot: 0n,
      lastExtendedSlot: 0,
      lastExtendedSlotStartIndex: 0,
      authority: PublicKey.default,
      addresses,
    },
  });
}

describe("getV0MessageSerializedLength", () => {
  it("matches web3.js MessageV0.serialize() byte count (static keys only)", () => {
    const payer = Keypair.generate().publicKey;
    const ix = new TransactionInstruction({
      programId: ComputeBudgetProgram.programId,
      keys: [{ pubkey: payer, isSigner: true, isWritable: true }],
      data: Buffer.from([1, 2, 3, 4]),
    });

    const message = new TransactionMessage({
      payerKey: payer,
      recentBlockhash: "11111111111111111111111111111111",
      instructions: [ix],
    }).compileToV0Message([]);

    expect(getV0MessageSerializedLength(message)).toBe(message.serialize().length);
    expect(getV0MessageSerializedLength(message)).toBeLessThan(PACKET_DATA_SIZE);
  });

  it("matches web3.js byte count with lookup table accounts", () => {
    const payer = Keypair.generate().publicKey;
    const inTable = Keypair.generate().publicKey;
    const table = makeLookupTable([inTable]);
    const ix = new TransactionInstruction({
      programId: SystemProgram.programId,
      keys: [
        { pubkey: payer, isSigner: true, isWritable: true },
        { pubkey: inTable, isSigner: false, isWritable: true },
      ],
      data: Buffer.from([9, 8, 7]),
    });

    const message = new TransactionMessage({
      payerKey: payer,
      recentBlockhash: "11111111111111111111111111111111",
      instructions: [ix],
    }).compileToV0Message([table]);

    expect(message.addressTableLookups.length).toBeGreaterThan(0);
    expect(getV0MessageSerializedLength(message)).toBe(message.serialize().length);
  });
});

describe("getGlobalLookupTableAccount", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("falls back to the built-in LUT address when no env var is set", async () => {
    const table = makeLookupTable([Keypair.generate().publicKey]);
    vi.stubEnv("VITE_GLOBAL_LOOKUP_TABLE_ADDRESS", "");
    const { getGlobalLookupTableAccount } = await import("./lookupTables");
    const connection = {
      getAddressLookupTable: vi.fn().mockResolvedValue({ value: table }),
    };
    const result = await getGlobalLookupTableAccount(connection as never);
    expect(result).toBe(table);
    expect(connection.getAddressLookupTable).toHaveBeenCalledWith(
      expect.any(PublicKey),
    );
  });

  it("returns the lookup table when configured", async () => {
    const table = makeLookupTable([Keypair.generate().publicKey]);
    vi.stubEnv("VITE_GLOBAL_LOOKUP_TABLE_ADDRESS", table.key.toBase58());
    const { getGlobalLookupTableAccount } = await import("./lookupTables");
    const connection = {
      getAddressLookupTable: vi.fn().mockResolvedValue({ value: table }),
    };
    const result = await getGlobalLookupTableAccount(connection as never);
    expect(result).toBe(table);
    expect(connection.getAddressLookupTable).toHaveBeenCalledWith(
      expect.any(PublicKey),
    );
  });

  it("returns null (does not throw) when the lookup table does not exist on-chain", async () => {
    vi.stubEnv("VITE_GLOBAL_LOOKUP_TABLE_ADDRESS", Keypair.generate().publicKey.toBase58());
    const { getGlobalLookupTableAccount } = await import("./lookupTables");
    const connection = {
      getAddressLookupTable: vi.fn().mockResolvedValue({ value: null }),
    };
    const result = await getGlobalLookupTableAccount(connection as never);
    expect(result).toBeNull();
  });

  it("swallows connection errors and returns null", async () => {
    vi.stubEnv("VITE_GLOBAL_LOOKUP_TABLE_ADDRESS", Keypair.generate().publicKey.toBase58());
    const { getGlobalLookupTableAccount } = await import("./lookupTables");
    const connection = {
      getAddressLookupTable: vi.fn().mockRejectedValue(new Error("rpc down")),
    };
    const result = await getGlobalLookupTableAccount(connection as never);
    expect(result).toBeNull();
  });
});
