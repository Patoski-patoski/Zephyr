// backend/src/utils/serialization.ts

/**
 * Recursively converts BigInt values in an object to strings.
 * This is necessary because JSON.stringify() cannot serialize BigInts by default.
 * @param obj The object to serialize.
 * @returns A new object with BigInts converted to strings.
 */
export function serializeBigInt(obj: any): any {
  return JSON.parse(
    JSON.stringify(obj, (key, value) => {
      if (typeof value === "bigint") {
        return value.toString();
      }
      return value;
    }),
  );
}
