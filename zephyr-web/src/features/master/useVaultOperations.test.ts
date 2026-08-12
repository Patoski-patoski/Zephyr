import { describe, it, expect } from "vitest";
import { PublicKey } from "@solana/web3.js";
import {
  getUniqueAccountCount,
  MAX_ATOMIC_ACCOUNT_COUNT,
  extractSignature,
  parseSolanaError,
  getTransactionOutcome,
  VaultOperationError,
} from "./useVaultOperations";

describe("useVaultOperations account estimation", () => {
  const mkKey = (fill: number) =>
    new PublicKey(new Uint8Array(Array(32).fill(fill))).toBase58();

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
