// backend/src/routes/tier.ts
//
// Week 9 — M3 Tier System API
//
// Routes (all mounted at /api/tier):
//
//   PUBLIC
//     GET  /masters/:address/tier           — current tier state
//     GET  /masters/:address/tier/history   — tier change audit log
//     GET  /masters/:address/performance    — daily performance snapshots
//     GET  /config                          — on-chain TierConfig (all 5 tiers)
//
//   PROTECTED (JWT — master wallet must own the vault)
//     POST /masters/:address/refresh        — force analytics re-computation
//
//   ADMIN (JWT — wallet must match ADMIN_WALLET env var)
//     POST /admin/set-verified-flags        — build set_verified_flags tx (unsigned)
//     POST /admin/approve-downgrade         — build approve_tier_downgrade tx (unsigned)

import { Router, Request, Response, NextFunction } from "express";
import { PublicKey, Transaction } from "@solana/web3.js";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { globalLimiter, walletAddressLimiter } from "../middleware/rateLimiter";
import { tierService } from "../services/TierService";
import { solanaService } from "@zephyr/core";
import { ForbiddenError, NotFoundError, BadRequestError } from "@zephyr/core";
import { handleZodError } from "../utils/errors/zodError";
import { serializeBigInt, logger } from "@zephyr/core";

import { prisma } from "@zephyr/db";
import {
  approveDowngradeSchema,
  publicKeySchema,
  setVerifiedFlagsSchema,
  tierHistoryQuerySchema,
  performanceQuerySchema,
} from "./schema";

const log = logger.child({ module: "tierRoutes" });
const router = Router();

// ─── Schemas

const masterAddressParams = z.object({
  address: publicKeySchema,
});

// ─── Admin guard

/**
 * Inline admin check — authenticate() must run first.
 * The ADMIN_WALLET env var holds the admin's Solana public key.
 * Matches the project's wallet-based auth model (no roles table).
 */
function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  const adminWallet = process.env.ADMIN_WALLET;
  if (!adminWallet) {
    log.warn("ADMIN_WALLET not set — all admin routes are unreachable");
    return next(new ForbiddenError("Admin wallet not configured on this server"));
  }
  if (req.user?.walletAddress !== adminWallet) {
    return next(new ForbiddenError("Admin access required"));
  }
  next();
}

// ─── Helper: resolve vault from master wallet address

async function resolveVaultByMasterWallet(address: string) {
  const vault = await prisma.masterExecutionVault.findUnique({
    where: { masterWallet: address },
    select: { id: true, masterWallet: true, isPaused: true },
  });
  if (!vault) {
    throw new NotFoundError("Master vault not found for this wallet address");
  }
  return vault;
}

// =============================================================================
// PUBLIC ROUTES
// =============================================================================

// ── GET /api/tier/masters/:address/tier ──────────────────────────────────────
//
// Current tier state: tier index, label, pending downgrade, verified flags
// decoded, and the six rolling metrics that feed into call_trade.

// ── Initialize tier config (admin only)
router.post("/initialize", async (req, res, next) => {
  try {
    const { adminWallet } = req.body;

    if (!adminWallet) {
      return res.status(400).json({ error: "adminWallet is required" });
    }

    const program = solanaService.getProgram();
    const adminPubkey = new PublicKey(adminWallet);
    const [tierConfigPda] = tierService.getTierConfigPDA();

    // Build initialize_tier_config instruction
    // IDL expects: initialize_tier_config(admin: Pubkey)
    // Accounts: { authority: Signer, tier_config: PDA, system_program: Program }
    const ix = await (program.methods as any)
      .initializeTierConfig(adminPubkey)
      .accountsPartial({
        authority: adminPubkey, // The signer/fee payer
        tierConfig: tierConfigPda,
        systemProgram: new PublicKey("11111111111111111111111111111111"),
      })
      .instruction();

    const connection = solanaService.getConnection();
    const { blockhash } = await connection.getLatestBlockhash();

    const tx = new Transaction().add(ix);
    tx.feePayer = adminPubkey;
    tx.recentBlockhash = blockhash;

    const txBase64 = tx.serialize({ requireAllSignatures: false }).toString("base64");

    res.json({
      success: true,
      message: "TierConfig initialization transaction built",
      transaction: txBase64,
      tierConfigPda: tierConfigPda.toBase58(),
    });
  } catch (error: any) {
    log.error("Failed to build TierConfig initialization tx", {
      error: error.message,
      stack: error.stack,
    });
    res.status(500).json({
      status: "error",
      message: error.message || "Failed to build transaction",
    });
  }
});

router.get(
  "/masters/:address/tier",
  globalLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = masterAddressParams.parse(req.params);
      const tierState = await tierService.getTierState(address);

      res.json({
        success: true,
        data: serializeBigInt(tierState),
      });
    } catch (error) {
      handleZodError(error, next);
      next(error);
    }
  },
);

// ── GET /api/tier/masters/:address/tier/history
//
// Ordered audit log of all tier changes. Newest first.
// Query: ?limit=50 (default, max 100)

router.get(
  "/masters/:address/tier/history",
  globalLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = masterAddressParams.parse(req.params);
      const { limit } = tierHistoryQuerySchema.parse(req.query);

      const vault = await resolveVaultByMasterWallet(address);
      const history = await tierService.getTierHistory(vault.id, limit);

      res.json({
        success: true,
        data: serializeBigInt(history),
        count: history.length,
      });
    } catch (error) {
      handleZodError(error, next);
      next(error);
    }
  },
);

// ── GET /api/tier/masters/:address/performance
//
// Daily performance snapshots. Newest first.
// Query: ?days=30 (default, max 365)
//
// Each row contains daily activity + rolling 30-day aggregates + tier at EOD.
// Used by the frontend to draw the tier-progression and AUM charts.

router.get(
  "/masters/:address/performance",
  globalLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = masterAddressParams.parse(req.params);
      const { days } = performanceQuerySchema.parse(req.query);

      const vault = await resolveVaultByMasterWallet(address);
      const snapshots = await tierService.getPerformanceSnapshots(vault.id, days);

      res.json({
        success: true,
        data: serializeBigInt(snapshots),
        count: snapshots.length,
        days,
      });
    } catch (error) {
      handleZodError(error, next);
      next(error);
    }
  },
);

// ── GET /api/tier/config
//
// On-chain TierConfig PDA — returns the five tier thresholds and fee splits
// as currently stored on the Solana program.
//
// Response is cached lightly via the service layer (no in-memory cache here —
// the on-chain config changes rarely and this is a cheap read).

router.get("/config", globalLimiter, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const config = await tierService.getProtocolTierConfig();
    res.json({
      success: true,
      data: serializeBigInt(config),
    });
  } catch (error) {
    next(error);
  }
});

// =============================================================================
// PROTECTED ROUTES (JWT — master wallet must own the vault)
// =============================================================================

// ── POST /api/tier/masters/:address/refresh ───────────────────────────────────
//
// Force the analytics aggregation service to re-compute rolling metrics for
// this vault right now. Useful when a master wants up-to-date tier data
// before the daily cron fires.
//
// Rate-limited by wallet address (walletAddressLimiter: 10 req / 15 min)
// so a single master can't spam re-computations.

router.post(
  "/masters/:address/refresh",
  authenticate,
  walletAddressLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = masterAddressParams.parse(req.params);

      const vault = await resolveVaultByMasterWallet(address);

      // Only the vault owner may trigger a refresh
      if (req.user?.walletAddress !== vault.masterWallet) {
        throw new ForbiddenError(
          "Only the master trader who owns this vault may trigger a refresh",
        );
      }

      log.info("Manual analytics refresh requested", {
        masterWallet: vault.masterWallet,
        requestedBy: req.user?.walletAddress,
      });

      const analyticsUrl = process.env.ANALYTICS_SERVICE_URL;
      if (analyticsUrl) {
        fetch(`${analyticsUrl}/internal/refresh/${vault.id}`, {
          method: "POST",
          headers: {
            "x-internal-key": process.env.INTERNAL_API_KEY ?? "",
          },
        }).catch((err) => log.error("Analytics refresh call failed", { message: err.message }));
      }

      res.json({
        success: true,
        message:
          "Analytics refresh triggered. Metrics will be updated within a few seconds. " +
          "Re-fetch GET /api/tier/masters/:address/tier to see the result.",
        data: { masterWallet: vault.masterWallet },
      });
    } catch (error) {
      handleZodError(error, next);
      next(error);
    }
  },
);

// =============================================================================
// ADMIN ROUTES (JWT + ADMIN_WALLET check)
// =============================================================================

// ── POST /api/tier/admin/set-verified-flags ───────────────────────────────────
//
// Build an unsigned set_verified_flags transaction for the admin to sign.
//
// Body: { masterVaultPda, newFlags }
//   newFlags is a 4-bit OR of:
//     0x01  IDENTITY_VERIFIED
//     0x02  RISK_ADJ_RETURN_POSITIVE
//     0x04  COPIER_PNL_NET_POSITIVE
//     0x08  GOVERNANCE_APPROVED
//
// Response: base64-encoded unsigned transaction.
// Admin signs and broadcasts client-side (same as risk param updates).

router.post(
  "/admin/set-verified-flags",
  authenticate,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { masterVaultPda, newFlags } = setVerifiedFlagsSchema.parse(req.body);

      const txBase64 = await tierService.buildSetVerifiedFlagsTx({
        adminWallet: req.user!.walletAddress,
        masterVaultPda,
        newFlags,
      });

      log.info("set_verified_flags tx built", {
        adminWallet: req.user!.walletAddress,
        masterVaultPda,
        newFlags: newFlags.toString(2).padStart(4, "0"),
      });

      res.json({
        success: true,
        transaction: txBase64,
        message:
          "Transaction built. Sign with the admin wallet and broadcast to apply verified flags.",
        data: {
          masterVaultPda,
          newFlags,
          newFlagsBinary: newFlags.toString(2).padStart(4, "0"),
          flagsDecoded: {
            identityVerified: (newFlags & 0b0001) !== 0,
            riskAdjReturnPositive: (newFlags & 0b0010) !== 0,
            copierPnlNetPositive: (newFlags & 0b0100) !== 0,
            governanceApproved: (newFlags & 0b1000) !== 0,
          },
        },
      });
    } catch (error) {
      handleZodError(error, next);
      next(error);
    }
  },
);

// ── POST /api/tier/admin/approve-downgrade
//
// Build an unsigned approve_tier_downgrade transaction.
//
// Body: { masterVaultPda, reject }
//   reject: false — confirm the downgrade (tier drops to pendingDowngradeTier)
//   reject: true  — reject the downgrade (tier stays at currentTier)
//
// Response: base64-encoded unsigned transaction.

router.post(
  "/admin/approve-downgrade",
  authenticate,
  requireAdmin,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { masterVaultPda, reject } = approveDowngradeSchema.parse(req.body);

      // Validate that this vault actually has a staged downgrade pending
      const vault = await prisma.masterExecutionVault.findUnique({
        where: { vaultPda: masterVaultPda },
        select: { pendingDowngradeTier: true, currentTier: true, masterWallet: true },
      });

      if (!vault) {
        throw new NotFoundError("Master vault not found");
      }

      if (vault.pendingDowngradeTier === 0) {
        throw new BadRequestError(
          "This vault has no pending tier downgrade. " +
            "A downgrade must be staged on-chain (via call_trade) before it can be approved.",
        );
      }

      const txBase64 = await tierService.buildApproveTierDowngradeTx({
        adminWallet: req.user!.walletAddress,
        masterVaultPda,
        reject,
      });

      const action = reject ? "rejected" : "approved";
      log.info(`Tier downgrade ${action}`, {
        adminWallet: req.user!.walletAddress,
        masterVaultPda,
        currentTier: vault.currentTier,
        pendingDowngradeTier: vault.pendingDowngradeTier,
      });

      res.json({
        success: true,
        transaction: txBase64,
        message: `Downgrade ${action}. Sign with the admin wallet and broadcast to apply.`,
        data: {
          masterVaultPda,
          masterWallet: vault.masterWallet,
          currentTier: vault.currentTier,
          pendingDowngradeTier: vault.pendingDowngradeTier,
          action,
        },
      });
    } catch (error) {
      handleZodError(error, next);
      next(error);
    }
  },
);

export default router;
