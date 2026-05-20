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

const masterVaultCreateSchema = z.object({
  masterWallet: z.string().refine(isValidPublicKey, {
    message: "Invalid master wallet address",
  }),
});

const copierVaultCreateSchema = z.object({
  masterWallet: z.string().refine(isValidPublicKey, {
    message: "Invalid master wallet address",
  }),
  riskParams: z.object({
    maxLossPct: z.number().int().min(1).max(100),
    maxTradeSizePct: z.number().int().min(1).max(100),
    maxDrawdownPct: z.number().int().min(1).max(100),
  }),
  customName: z.string().min(1).optional(),
});

const listVaultsSchema = z.object({
  copier: publicKeySchema.optional(),
  master: publicKeySchema.optional(),
  ...paginationSchema,
});

const vaultAddressSchema = z.object({
  vaultAddress: z.string().refine(
    (val) => {
      try {
        new PublicKey(val);
        return true;
      } catch {
        return false;
      }
    },
    { message: "Invalid Solana vault address" },
  ),
});

const copierVaultSyncSchema = z.object({
  vaultPda: z.string().refine(
    (val) => {
      try {
        new PublicKey(val);
        return true;
      } catch {
        return false;
      }
    },
    { message: "Invalid vault PDA" },
  ),
  masterVault: z.string().refine(
    (val) => {
      try {
        new PublicKey(val);
        return true;
      } catch {
        return false;
      }
    },
    { message: "Invalid master vault address" },
  ),
});

// user schema

const usernameSchema = z.object({
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/, "Username can only contain letters, numbers, and underscores"),
});

const updateUserBodySchema = z.object({
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/, "Username can only contain letters, numbers, and underscores")
    .optional(),
  displayName: z.string().min(1).max(50).optional(),
  bio: z.string().max(160).optional(),
  avatar: z.string().url().optional(),
  twitter: z.string().max(100).optional(),
  discord: z.string().max(100).optional(),
  telegram: z.string().max(100).optional(),
});

const userAddressSchema = z.object({
  address: z.string().refine(isValidPublicKey, {
    message: "Invalid wallet address",
  }),
});

const manualTriggerSchema = z.object({
  vaultAddress: z.string().refine(isValidPublicKey, {
    message: "Invalid Solana vault address",
  }),
  // Optional: caller can supply a price override (for testing / emergency).
  // If omitted, the latest Pyth price is fetched automatically.
  oraclePriceOverride: z.number().int().positive().optional(),
});

// Used by GET /api/tier/masters/:address/tier/history
const tierHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// Used by GET /api/tier/masters/:address/performance
const performanceQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});

// Used by POST /api/tier/admin/set-verified-flags
const setVerifiedFlagsSchema = z.object({
  masterVaultPda: publicKeySchema,
  newFlags: z.number().int().min(0).max(15),
});

// Used by POST /api/tier/admin/approve-downgrade
const approveDowngradeSchema = z.object({
  masterVaultPda: publicKeySchema,
  reject: z.boolean(),
});

// types
export type ListVaultsQuery = z.infer<typeof listVaultsSchema>;

export {
  nonceRequestSchema,
  verifyRequestSchema,
  updateUserBodySchema,
  userAddressSchema,
  vaultAddressSchema,
  masterVaultCreateSchema,
  manualTriggerSchema,
  copierVaultCreateSchema,
  copierVaultSyncSchema,
  listVaultsSchema,
  publicKeySchema,
  paginationSchema,
  listVaultsCursorSchema,
  tierHistoryQuerySchema,
  performanceQuerySchema,
  setVerifiedFlagsSchema,
  approveDowngradeSchema,
  ListVaultsCursorQuery,
  usernameSchema,
};
