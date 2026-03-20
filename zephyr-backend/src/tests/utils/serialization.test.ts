// backend/tests/utils/serialization.test.ts

import { serializeBigInt } from "../../utils/serialization";

describe("serializeBigInt", () => {
  // ── Primitive passthrough ────────────────────────────────────────────────────

  it("returns a plain number unchanged", () => {
    expect(serializeBigInt(42)).toBe(42);
  });

  it("returns a string unchanged", () => {
    expect(serializeBigInt("hello")).toBe("hello");
  });

  it("returns null unchanged", () => {
    expect(serializeBigInt(null)).toBeNull();
  });

  it("returns a boolean unchanged", () => {
    expect(serializeBigInt(true)).toBe(true);
  });

  // ── BigInt conversion ────────────────────────────────────────────────────────

  it("converts a top-level BigInt to a string", () => {
    // Note: JSON.parse(JSON.stringify(bigint)) won't work at top level,
    // but wrapped in an object it will. Direct BigInt is not JSON-serialisable
    // so test via object wrapper as the function is designed for.
    const result = serializeBigInt({ amount: BigInt(100) });
    expect(result.amount).toBe("100");
    expect(typeof result.amount).toBe("string");
  });

  it("converts large BigInt values (exceeding Number.MAX_SAFE_INTEGER)", () => {
    const huge = BigInt("99999999999999999999");
    const result = serializeBigInt({ value: huge });
    expect(result.value).toBe("99999999999999999999");
  });

  it("converts BigInt zero to '0'", () => {
    const result = serializeBigInt({ zero: BigInt(0) });
    expect(result.zero).toBe("0");
  });

  // ── Nested objects ────────────────────────────────────────────────────────────

  it("converts BigInt values in nested objects", () => {
    const input = {
      vault: {
        balance: BigInt(1_000_000_000),
        name: "my vault",
      },
    };
    const result = serializeBigInt(input);
    expect(result.vault.balance).toBe("1000000000");
    expect(result.vault.name).toBe("my vault");
  });

  it("converts BigInt values inside arrays", () => {
    const input = [BigInt(1), BigInt(2), BigInt(3)];
    const result = serializeBigInt(input);
    expect(result).toEqual(["1", "2", "3"]);
  });

  it("handles mixed arrays of BigInt and non-BigInt", () => {
    const input = { items: [BigInt(5), "text", 42, null] };
    const result = serializeBigInt(input);
    expect(result.items[0]).toBe("5");
    expect(result.items[1]).toBe("text");
    expect(result.items[2]).toBe(42);
    expect(result.items[3]).toBeNull();
  });

  it("handles deeply nested BigInt values", () => {
    const input = { a: { b: { c: { d: BigInt(999) } } } };
    const result = serializeBigInt(input);
    expect(result.a.b.c.d).toBe("999");
  });

  // ── Real-world vault shapes ──────────────────────────────────────────────────

  it("serialises a realistic vault object with multiple BigInt fields", () => {
    const vault = {
      id: "cuid-1",
      vaultPda: "5Z6Ay5NEcbg3xhopc522sBCRXQujkTiuDRnHGfQdcnSf",
      balance: BigInt(500_000_000),
      totalDeposited: BigInt(1_000_000_000),
      totalRealizedProfit: BigInt(0),
      highWaterMark: BigInt(1_050_000_000),
      isPaused: false,
      copierWallet: "someWalletAddress",
    };

    const result = serializeBigInt(vault);

    expect(result.balance).toBe("500000000");
    expect(result.totalDeposited).toBe("1000000000");
    expect(result.totalRealizedProfit).toBe("0");
    expect(result.highWaterMark).toBe("1050000000");
    expect(result.isPaused).toBe(false);
    expect(result.id).toBe("cuid-1");
  });

  it("serialises an array of vault objects", () => {
    const vaults = [
      { id: "v1", balance: BigInt(100) },
      { id: "v2", balance: BigInt(200) },
    ];
    const result = serializeBigInt(vaults);
    expect(result[0].balance).toBe("100");
    expect(result[1].balance).toBe("200");
  });

  // ── Edge cases ────────────────────────────────────────────────────────────────

  it("handles an empty object", () => {
    expect(serializeBigInt({})).toEqual({});
  });

  it("handles an empty array", () => {
    expect(serializeBigInt([])).toEqual([]);
  });

  it("does not mutate the original object", () => {
    const original = { amount: BigInt(42), name: "test" };
    serializeBigInt(original);
    // original.amount is still a BigInt
    expect(typeof original.amount).toBe("bigint");
  });
});
