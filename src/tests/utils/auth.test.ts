// backend/tests/utils/auth.test.ts

import nacl from "tweetnacl";
import bs58 from "bs58";
import { Keypair } from "@solana/web3.js";
import {
  verifySignature,
  generateAuthMessage,
  extractNonceFromMessage,
  isValidPublicKey,
} from "../../utils/auth";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function signMessage(keypair: Keypair, message: string): Uint8Array {
  const msgBytes = new TextEncoder().encode(message);
  return nacl.sign.detached(msgBytes, keypair.secretKey);
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("verifySignature", () => {
  let keypair: Keypair;
  const message = "Sign this message to authenticate with Zephyr.\nNonce: abc123";

  beforeEach(() => {
    keypair = Keypair.generate();
  });

  it("returns true for a valid signature (Uint8Array format)", () => {
    const sig = signMessage(keypair, message);
    expect(verifySignature(keypair.publicKey.toBase58(), sig, message)).toBe(true);
  });

  it("returns true for a valid signature (object-with-numeric-keys format — from JSON.stringify)", () => {
    const sig = signMessage(keypair, message);
    // Simulate what happens when a Uint8Array is serialized via JSON.stringify
    const sigAsObject = JSON.parse(JSON.stringify(Array.from(sig)));
    const sigObj: Record<string, number> = {};
    sigAsObject.forEach((v: number, i: number) => {
      sigObj[i] = v;
    });
    expect(verifySignature(keypair.publicKey.toBase58(), sigObj, message)).toBe(true);
  });

  it("returns true for a valid base58-encoded signature string", () => {
    const sig = signMessage(keypair, message);
    const base58Sig = bs58.encode(sig);
    expect(verifySignature(keypair.publicKey.toBase58(), base58Sig, message)).toBe(true);
  });

  it("returns false when the message has been tampered with", () => {
    const sig = signMessage(keypair, message);
    expect(verifySignature(keypair.publicKey.toBase58(), sig, message + " tampered")).toBe(false);
  });

  it("returns false when the signature belongs to a different keypair", () => {
    const otherKeypair = Keypair.generate();
    const sig = signMessage(otherKeypair, message);
    expect(verifySignature(keypair.publicKey.toBase58(), sig, message)).toBe(false);
  });

  it("returns false for an invalid (short) signature buffer", () => {
    const badSig = new Uint8Array(10).fill(0);
    expect(verifySignature(keypair.publicKey.toBase58(), badSig, message)).toBe(false);
  });

  it("returns false for an empty signature object", () => {
    expect(verifySignature(keypair.publicKey.toBase58(), {}, message)).toBe(false);
  });

  it("returns false for an invalid public key", () => {
    const sig = signMessage(keypair, message);
    expect(verifySignature("invalid-pubkey", sig, message)).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("generateAuthMessage", () => {
  it("returns a message and a nonce string", () => {
    const { message, nonce } = generateAuthMessage();
    expect(typeof message).toBe("string");
    expect(typeof nonce).toBe("string");
    expect(message.length).toBeGreaterThan(0);
    expect(nonce.length).toBeGreaterThan(0);
  });

  it("embeds the nonce inside the message", () => {
    const { message, nonce } = generateAuthMessage();
    expect(message).toContain(nonce);
  });

  it("contains a timestamp in the message", () => {
    const { message } = generateAuthMessage();
    expect(message).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/); // ISO 8601
  });

  it("generates a different nonce on each call", () => {
    const first = generateAuthMessage();
    const second = generateAuthMessage();
    expect(first.nonce).not.toBe(second.nonce);
  });

  it("nonce is base58-encoded (no 0/O/I/l characters)", () => {
    const { nonce } = generateAuthMessage();
    expect(nonce).toMatch(/^[123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz]+$/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("extractNonceFromMessage", () => {
  it("extracts the nonce from a well-formed message", () => {
    const { message, nonce } = generateAuthMessage();
    expect(extractNonceFromMessage(message)).toBe(nonce);
  });

  it("returns null when the message has no Nonce line", () => {
    expect(extractNonceFromMessage("Hello world")).toBeNull();
  });

  it("returns null for an empty string", () => {
    expect(extractNonceFromMessage("")).toBeNull();
  });

  it("handles a manually crafted message correctly", () => {
    const msg = "Authenticate\nNonce: MyNonce123\nTimestamp: 2024-01-01";
    expect(extractNonceFromMessage(msg)).toBe("MyNonce123");
  });
});

// ─────────────────────────────────────────────────────────────────────────────

describe("isValidPublicKey", () => {
  it("returns true for a valid Solana public key", () => {
    const kp = Keypair.generate();
    expect(isValidPublicKey(kp.publicKey.toBase58())).toBe(true);
  });

  it("returns true for a known valid mainnet address", () => {
    expect(isValidPublicKey("11111111111111111111111111111111")).toBe(true);
  });

  it("returns false for an empty string", () => {
    expect(isValidPublicKey("")).toBe(false);
  });

  it("returns false for a random non-base58 string", () => {
    expect(isValidPublicKey("not-a-valid-key!@#")).toBe(false);
  });

  it("returns false for a string that is too short", () => {
    expect(isValidPublicKey("abc")).toBe(false);
  });

  it("returns false for a string with invalid base58 characters (0, O, I, l)", () => {
    // These characters are excluded from base58
    expect(isValidPublicKey("0OIl111111111111111111111111111111111111111")).toBe(false);
  });
});
