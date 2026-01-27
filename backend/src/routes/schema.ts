import { z } from 'zod';
import { isValidPublicKey } from "../utils/auth";

const vaultInitializeSchema = z.object({
    masterAddress: z.string().refine(isValidPublicKey),
    maxLossPct: z.number().min(1).max(100),
    maxTradeSizePct: z.number().min(1).max(100),
    maxDrawdownPct: z.number().min(1).max(100),
});

const vaultConfirmSchema = z.object({
    vaultAddress: z.string().refine(isValidPublicKey),
    signature: z.string(),
});

const listVaultsSchema = z.object({
    copier: z.string().refine(isValidPublicKey).optional(),
    master: z.string().refine(isValidPublicKey).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
    offset: z.coerce.number().int().min(0).optional().default(0),
});

const vaultAddressSchema = z.object({
    address: z.string().refine(isValidPublicKey),
});

export {
    vaultAddressSchema,
    vaultInitializeSchema,
    listVaultsSchema,
    vaultConfirmSchema
}