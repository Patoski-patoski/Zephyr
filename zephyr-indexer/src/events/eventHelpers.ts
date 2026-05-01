/**
 * Safely parse a Unix timestamp from an Anchor event field.
 * Anchor may emit timestamps as BN objects (with .toNumber()) or
 * as hex strings (from BN.toString() in JSON serialization).
 *
 * @returns JavaScript milliseconds timestamp
 */
export function parseEventTimestamp(raw: unknown): number {
  if (typeof raw === "string") {
    return parseInt(raw, 16) * 1000;
  }
  if (raw && typeof (raw as any).toNumber === "function") {
    return (raw as any).toNumber() * 1000;
  }
  return Date.now();
}

/**
 * Safely parse a numeric value from an Anchor event field to BigInt.
 * Anchor may emit numbers as BN objects (with .toString() returning hex)
 * or as decimal/hex strings.
 */
export function parseEventBigInt(value: unknown): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return BigInt(Math.floor(value));
  const str = String(value);
  try {
    return BigInt(str);
  } catch {
    return BigInt(`0x${str}`);
  }
}
