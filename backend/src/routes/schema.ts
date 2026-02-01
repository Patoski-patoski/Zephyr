import { z } from "zod";
import { PublicKey } from "@solana/web3.js";

import { isValidPublicKey } from "../utils/auth";

const paginationSchema = {
  limit: z.coerce
    .number()
    .int()
    .min(1, "limit must be >= 1")
    .max(100, "limit cannot exceed 100")
    .default(20),
};

const publicKeySchema = z.string().refine(
  (val) => {
    try {
      new PublicKey(val);
      return true;
    } catch {
      return false;
    }
  },
  { message: "Invalid Solana public key" },
);

const listVaultsCursorSchema = z.object({
  copier: publicKeySchema.optional(),
  master: publicKeySchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),

  cursor: z
    .object({
      createdAt: z.coerce.date(),
      id: z.string(),
    })
    .optional(),
});

type ListVaultsCursorQuery = z.infer<typeof listVaultsCursorSchema>;

//auth schema
const nonceRequestSchema = z.object({
  walletAddress: z.string().refine(isValidPublicKey, {
    message: "Invalid wallet address",
  }),
});

const verifyRequestSchema = z.object({
  walletAddress: z.string().refine(isValidPublicKey, {
    message: "Invalid wallet address",
  }),
  signature: z.union([
    z.string().min(1, "Signature is required"),
    z.array(z.number()).min(1, "Signature is required"),
  ]),
  message: z.string().min(1, "Message is required"),
});

// vault schema

const vaultInitializeSchema = z.object({
  masterAddress: z.string().refine(isValidPublicKey),
  maxLossPct: z.number().min(1).max(100),
  maxTradeSizePct: z.number().min(1).max(100),
  maxDrawdownPct: z.number().min(1).max(100),
});

const vaultConfirmSchema = z.object({
  vaultAddress: z.string().refine(isValidPublicKey),
  signature: z.string(),
  customName: z.string().min(1).optional(),
});

const listVaultsSchema = z.object({
  copier: publicKeySchema.optional(),
  master: publicKeySchema.optional(),
  ...paginationSchema,
});

const vaultAddressSchema = z.object({
  address: z.string().refine(isValidPublicKey),
});

// user schema

const updateUserBodySchema = z.object({
  displayName: z.string().min(1).optional(),
  bio: z.string().min(1).optional(),
  avatar: z.string().url().optional(),
});

const userAddressSchema = z.object({
  address: z.string().refine(isValidPublicKey, {
    message: "Invalid wallet address",
  }),
});

// types
export type ListVaultsQuery = z.infer<typeof listVaultsSchema>;

export {
  nonceRequestSchema,
  verifyRequestSchema,
  updateUserBodySchema,
  userAddressSchema,
  vaultAddressSchema,
  vaultInitializeSchema,
  vaultConfirmSchema,
  listVaultsSchema,
  publicKeySchema,
  paginationSchema,
  listVaultsCursorSchema,
  ListVaultsCursorQuery,
};
