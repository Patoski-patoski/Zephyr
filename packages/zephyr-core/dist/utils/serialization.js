"use strict";
// backend/src/utils/serialization.ts
Object.defineProperty(exports, "__esModule", { value: true });
exports.serializeBigInt = serializeBigInt;
/**
 * Recursively converts BigInt values in an object to strings.
 * This is necessary because JSON.stringify() cannot serialize BigInts by default.
 * @param obj The object to serialize.
 * @returns A new object with BigInts converted to strings.
 */
function serializeBigInt(obj) {
    return JSON.parse(JSON.stringify(obj, (key, value) => {
        if (typeof value === "bigint") {
            return value.toString();
        }
        if (value && typeof value === "object" && value.constructor.name === "Decimal") {
            return value.toString();
        }
        return value;
    }));
}
