/**
 * Recursively converts BigInt values in an object to strings.
 * This is necessary because JSON.stringify() cannot serialize BigInts by default.
 * @param obj The object to serialize.
 * @returns A new object with BigInts converted to strings.
 */
export declare function serializeBigInt(obj: any): any;
