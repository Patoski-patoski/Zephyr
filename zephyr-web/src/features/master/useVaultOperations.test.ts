import { describe, it, expect, vi } from "vitest";
import {
  PublicKey,
  TransactionExpiredBlockheightExceededError,
  type Connection,
} from "@solana/web3.js";
import {
  getUniqueAccountCount,
  MAX_ATOMIC_ACCOUNT_COUNT,
  V1_MAX_ATOMIC_ACCOUNT_COUNT,
  extractSignature,
  parseSolanaError,
  getTransactionOutcome,
  buildAtomicRemainingAccounts,
  VaultOperationError,
  confirmTradeByPolling,
} from "./useVaultOperations";

const mkKey = (fill: number) =>
  new PublicKey(new Uint8Array(Array(32).fill(fill))).toBase58();

describe("useVaultOperations account estimation", () => {
  it("counts unique pubkeys across remaining accounts and swap/setup instructions", () => {
    const remainingAccounts = [
      { pubkey: new PublicKey(mkKey(1)) },
      { pubkey: new PublicKey(mkKey(2)) },
    ];

    const setupInstructions = [
      {
        programId: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
        accounts: [
          { pubkey: mkKey(2), isSigner: false, isWritable: false },
          { pubkey: mkKey(3), isSigner: false, isWritable: true },
        ],
        data: "",
      },
    ];

    const swapInstruction = {
      programId: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
      accounts: [
        { pubkey: mkKey(4), isSigner: false, isWritable: true },
        { pubkey: mkKey(1), isSigner: false, isWritable: false },
      ],
      data: "",
    };

    const count = getUniqueAccountCount(
      remainingAccounts,
      setupInstructions,
      swapInstruction,
      [new PublicKey(mkKey(5))],
    );

    expect(count).toBe(5);
  });

  it("recognizes when account count exceeds atomic threshold", () => {
    const remainingAccounts = Array.from({ length: 30 }, (_, i) => ({
      pubkey: new PublicKey(mkKey(i + 1)),
    }));

    const swapInstruction = {
      programId: "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
      accounts: Array.from({ length: 40 }, (_, i) => ({
        pubkey: mkKey(i + 101),
        isSigner: false,
        isWritable: false,
      })),
      data: "",
    };

    const count = getUniqueAccountCount(
      remainingAccounts,
      [],
      swapInstruction,
    );

    expect(count).toBeGreaterThan(MAX_ATOMIC_ACCOUNT_COUNT);
  });

  it("raises the account soft cap for the v1 format", () => {
    expect(V1_MAX_ATOMIC_ACCOUNT_COUNT).toBeGreaterThan(MAX_ATOMIC_ACCOUNT_COUNT);
    expect(V1_MAX_ATOMIC_ACCOUNT_COUNT).toBe(256);
  });
});

describe("buildAtomicRemainingAccounts", () => {
  const key = (fill: number) => new PublicKey(mkKey(fill));
  const healthy = (fill: number) => ({
    pubkey: key(fill),
    decodedOk: true,
    isPaused: false,
  });
  const paused = (fill: number) => ({
    pubkey: key(fill),
    decodedOk: true,
    isPaused: true,
  });
  const stale = (fill: number) => ({
    pubkey: key(fill),
    decodedOk: false,
    isPaused: false,
  });

  it("passes through every fetched healthy copier vault as writable", () => {
    const accounts = buildAtomicRemainingAccounts(
      [healthy(1), healthy(2)],
      2,
    );
    expect(accounts).toHaveLength(2);
    for (const a of accounts) {
      expect(a.isWritable).toBe(true);
      expect(a.isSigner).toBe(false);
    }
  });

  it("tolerates extra fetched vaults", () => {
    const accounts = buildAtomicRemainingAccounts(
      [healthy(1), healthy(2), healthy(3)],
      2,
    );
    expect(accounts).toHaveLength(3);
  });

  it("drops paused vaults when healthy + stale still satisfy the count", () => {
    const accounts = buildAtomicRemainingAccounts(
      [healthy(1), stale(2), paused(3)],
      2,
    );
    expect(accounts).toHaveLength(2);
    expect(accounts.map((a) => a.pubkey.toBase58())).toEqual([
      key(1).toBase58(),
      key(2).toBase58(),
    ]);
  });

  it("keeps all healthy + stale accounts (no cap to the count)", () => {
    const accounts = buildAtomicRemainingAccounts(
      [healthy(1), healthy(2), healthy(4), stale(3), paused(5)],
      2,
    );
    expect(accounts).toHaveLength(4);
    expect(accounts.some((a) => a.pubkey.equals(key(5)))).toBe(false);
  });

  it("includes paused vaults as a last resort when the count can't be met otherwise", () => {
    const accounts = buildAtomicRemainingAccounts(
      [healthy(1), stale(2), paused(3)],
      3,
    );
    expect(accounts.map((a) => a.pubkey.toBase58())).toEqual([
      key(1).toBase58(),
      key(2).toBase58(),
      key(3).toBase58(),
    ]);
  });

  it("throws a clear error when fewer vaults are fetched than the on-chain count", () => {
    expect(() => buildAtomicRemainingAccounts([healthy(1)], 2)).toThrow(
      VaultOperationError,
    );
    expect(() => buildAtomicRemainingAccounts([healthy(1)], 2)).toThrow(
      /copier vault\(s\) are tracked/,
    );
    expect(() =>
      buildAtomicRemainingAccounts([healthy(1), stale(2)], 3),
    ).toThrow(VaultOperationError);
  });
});

describe("confirmation-timeout handling", () => {
  const SIG =
    "4roRkzqZ4zCvVhV1qa4poKG2VggxYDrfNkcxfiCpVHeVy9kazHjCiKpJ9oYcYpBotTzocbk31gmMMgjRzUiCcn43";

  it("extracts the signature from the raw web3.js timeout error message", () => {
    const err = new Error(
      `Transaction was not confirmed in 60.00 seconds. It is unknown if it succeeded or failed. Check signature ${SIG} using the Solana Explorer or CLI tools.`,
    );
    expect(extractSignature(err)).toBe(SIG);
  });

  it("returns null when no signature is present", () => {
    expect(extractSignature(new Error("connection reset"))).toBeNull();
  });

  it("extracts the signature from a blockheight-exceeded confirmation error", () => {
    const err = new TransactionExpiredBlockheightExceededError(SIG);
    expect(extractSignature(err)).toBe(SIG);
  });

  it("extracts the signature from a raw blockheight-exceeded message", () => {
    const err = new Error(
      `Signature ${SIG} has expired: block height exceeded.`,
    );
    expect(extractSignature(err)).toBe(SIG);
  });

  it("maps a confirmation timeout to a friendly message without raw text", () => {
    const msg = parseSolanaError(
      new Error(
        `Transaction was not confirmed in 60.00 seconds. It is unknown if it succeeded or failed. Check signature ${SIG} using the Solana Explorer or CLI tools.`,
      ),
    );
    expect(msg).not.toContain("not confirmed in");
    expect(msg).not.toContain(SIG);
    expect(msg).toContain("check your dashboard");
  });

  it("classifies on-chain signature statuses into simple outcomes", () => {
    expect(getTransactionOutcome(null)).toBe("unknown");
    expect(getTransactionOutcome({ confirmationStatus: null })).toBe("unknown");
    expect(
      getTransactionOutcome({ confirmationStatus: "processed", err: null }),
    ).toBe("succeeded");
    expect(
      getTransactionOutcome({ confirmationStatus: "finalized", err: null }),
    ).toBe("succeeded");
    expect(
      getTransactionOutcome({ confirmationStatus: "confirmed", err: new Error("x") }),
    ).toBe("failed");
  });

  it("carries the signature on VaultOperationError for the explorer link", () => {
    const opErr = new VaultOperationError("We couldn't confirm your deposit.", {
      signature: SIG,
      unknownOutcome: true,
    });
    expect(opErr).toBeInstanceOf(Error);
    expect(opErr.signature).toBe(SIG);
    expect(opErr.unknownOutcome).toBe(true);
  });
});

describe("confirmTradeByPolling", () => {
  const SIG =
    "4roRkzqZ4zCvVhV1qa4poKG2VggxYDrfNkcxfiCpVHeVy9kazHjCiKpJ9oYcYpBotTzocbk31gmMMgjRzUiCcn43";

  const mockConnection = (opts: {
    statuses: Array<{
      confirmationStatus?: string | null;
      err?: unknown;
    } | null>;
    blockHeight?: number;
  }): Connection =>
    ({
      getSignatureStatuses: vi
        .fn<
          (
            signatures: string[],
          ) => Promise<{ value: typeof opts.statuses }>
        >()
        .mockResolvedValue({ value: opts.statuses }),
      getBlockHeight: vi
        .fn<() => Promise<number>>()
        .mockResolvedValue(opts.blockHeight ?? 0),
    }) as unknown as Connection;

  it("returns succeeded as soon as the network records the transaction", async () => {
    const connection = mockConnection({
      statuses: [{ confirmationStatus: "confirmed", err: null }],
    });
    await expect(
      confirmTradeByPolling(connection, SIG, 1000),
    ).resolves.toBe("succeeded");
  });

  it("returns failed when the recorded transaction has an error", async () => {
    const connection = mockConnection({
      statuses: [
        { confirmationStatus: "confirmed", err: new Error("swap failed") },
      ],
    });
    await expect(
      confirmTradeByPolling(connection, SIG, 1000),
    ).resolves.toBe("failed");
  });

  it("returns unknown when the blockhash window passed with no record", async () => {
    // Null status → getBlockHeight is past the expiry (lastValidBlockHeight + 5),
    // so the final reconcile also finds nothing → unknown.
    const connection = mockConnection({
      statuses: [null, null],
      blockHeight: 2000,
    });
    await expect(
      confirmTradeByPolling(connection, SIG, 1000),
    ).resolves.toBe("unknown");
  });

  it("reports succeeded when the final reconcile catches a just-landed tx", async () => {
    // First poll: no record → checks block height which is already past expiry,
    // triggering the final reconcile, where the tx has just landed.
    const connection = {
      getSignatureStatuses: vi
        .fn()
        .mockResolvedValueOnce({ value: [null] })
        .mockResolvedValueOnce({
          value: [{ confirmationStatus: "finalized", err: null }],
        }),
      getBlockHeight: vi.fn(async () => 2000),
    } as unknown as Connection;
    await expect(
      confirmTradeByPolling(connection, SIG, 1000),
    ).resolves.toBe("succeeded");
  });
});
