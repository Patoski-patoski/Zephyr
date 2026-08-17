import express from "express";
import { authenticate } from "../middleware/auth";
import { masterVaultService } from "../services/MasterVaultService";
import { copierVaultService } from "../services/CopierVaultService";
import { PublicKey } from "@solana/web3.js";
import { ForbiddenError, NotFoundError, solanaService } from "@zephyr/core";
import { handleZodError } from "../utils/errors/zodError";
import {
  masterVaultCreateSchema,
  copierVaultCreateSchema,
  copierVaultSyncSchema,
  vaultAddressSchema,
} from "./schema";
import { serializeBigInt } from "@zephyr/core";
import { prisma } from "@zephyr/db";
import { cachingService, CACHE_TTL } from "../services/RedisCachingService";

const router = express.Router();

// ============================================
// MASTER VAULT ROUTES
// ============================================

/**
 * POST /api/vaults/master
 * Create or update a Master Execution Vault for the authenticated user.
 */
router.post("/master_vault", authenticate, async (req, res, next) => {
  try {
    const { masterWallet } = masterVaultCreateSchema.parse(req.body);

    if (req.user?.walletAddress !== masterWallet) {
      // Throw a custom security error if wallets do not match
      throw new ForbiddenError("Unauthorized access: Wallet address does not match.");
    }

    const masterVault = await masterVaultService.createOrUpdateMasterVault(masterWallet);
    res.status(201).json({
      success: true,
      message: "Master Execution Vault created or updated successfully.",
      data: serializeBigInt(masterVault),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/vaults/master
 * Get all active Master Execution Vaults for the leaderboard.
 */
router.get("/master_vault", async (req, res, next) => {
  try {
    const masterVaults = await masterVaultService.getAllActiveMasterVaults();
    res.json({
      success: true,
      data: serializeBigInt(masterVaults),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/vaults/master/:masterWallet
 * Get a specific Master Execution Vault by the master's wallet address.
 */
router.get("/master/:masterWallet", async (req, res, next) => {
  try {
    const { masterWallet } = req.params;
    const masterVault = await masterVaultService.getMasterVaultByWallet(masterWallet);
    if (!masterVault) {
      throw new NotFoundError("Master Execution Vault not found");
    }
    res.json({
      success: true,
      data: serializeBigInt(masterVault),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/vaults/master/:masterWallet/copiers
 * Get all copier vaults for a specific master vault.
 */
router.get("/master/:masterWallet/copiers", async (req, res, next) => {
  try {
    const { masterWallet } = req.params;
    const copiers = await copierVaultService.getCopierVaultsForMaster(masterWallet);
    res.json({
      success: true,
      data: serializeBigInt(copiers),
    });
  } catch (error) {
    next(error);
  }
});

// ============================================
// COPIER VAULT ROUTES
// ============================================

/**
 * POST /api/vaults/copier_vault
 * Create a new Copier Vault for the authenticated user to follow a master.
 */
router.post("/copier_vault", authenticate, async (req, res, next) => {
  try {
    const { masterWallet, riskParams, customName } = copierVaultCreateSchema.parse(req.body);
    const copierWallet = req.user!.walletAddress;

    // Prevent self-copying
    if (copierWallet === masterWallet) {
      res.status(400).json({
        success: false,
        message: "You cannot copy your own vault. Please select a different master trader.",
      });
      return;
    }

    const copierVault = await copierVaultService.createCopierVault(
      copierWallet,
      masterWallet,
      riskParams,
      customName,
    );

    res.status(201).json({
      success: true,
      message: "Copier Vault created successfully.",
      data: serializeBigInt(copierVault),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * POST /api/vaults/copier_vault/sync
 * Sync an existing copier vault (on-chain) with the database.
 * Used when vault exists on-chain but not in database.
 */
router.post("/copier_vault/sync", authenticate, async (req, res, next) => {
  try {
    const { vaultPda, masterVault } = copierVaultSyncSchema.parse(req.body);
    const copierWallet = req.user!.walletAddress;

    const copierVault = await copierVaultService.syncCopierVault(
      copierWallet,
      vaultPda,
      masterVault,
    );

    res.status(201).json({
      success: true,
      message: "Copier Vault synced successfully.",
      data: serializeBigInt(copierVault),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/vaults/copier/:copierWallet
 * Get all copier vaults for a specific copier.
 */
router.get("/copier/:copierWallet", async (req, res, next) => {
  try {
    const { copierWallet } = req.params;
    const vaults = await copierVaultService.getCopierVaultsForCopier(copierWallet);
    res.json({
      success: true,
      data: serializeBigInt(vaults),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/vaults/copier/:address/risk-params
 * Update risk parameters for a copier vault.
 */
router.put("/copier/:address/risk-params", authenticate, async (req, res, next) => {
  try {
    const { address } = req.params;
    const copierWallet = req.user!.walletAddress;

    const vault = await copierVaultService.getCopierVaultByPDA(address);
    if (!vault) {
      throw new NotFoundError("Copier Vault not found.");
    }

    if (vault.copierWallet !== copierWallet) {
      throw new ForbiddenError("Unauthorized: You do not own this vault.");
    }

    const updatedVault = await copierVaultService.updateRiskParams(address, req.body);
    res.json({
      success: true,
      message: "Risk parameters updated successfully.",
      data: serializeBigInt(updatedVault),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/vaults/copier/:address/pause
 * Pause a copier vault.
 */
router.post("/copier/:address/pause", authenticate, async (req, res, next) => {
  try {
    const { address } = req.params;
    const copierWallet = req.user!.walletAddress;

    const vault = await copierVaultService.getCopierVaultByPDA(address);
    if (!vault) throw new NotFoundError("Copier Vault not found.");
    if (vault.copierWallet !== copierWallet) throw new ForbiddenError("Unauthorized.");

    // Sync from chain to update isPaused status
    const updatedVault = await copierVaultService.syncCopierVaultFromChain(address);
    res.json({
      success: true,
      message: "Vault status synced from chain.",
      data: serializeBigInt(updatedVault),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/vaults/copier/:address/resume
 * Resume a copier vault.
 */
router.post("/copier/:address/resume", authenticate, async (req, res, next) => {
  try {
    const { address } = req.params;
    const copierWallet = req.user!.walletAddress;

    const vault = await copierVaultService.getCopierVaultByPDA(address);
    if (!vault) throw new NotFoundError("Copier Vault not found.");
    if (vault.copierWallet !== copierWallet) throw new ForbiddenError("Unauthorized.");

    // Sync from chain to update isPaused status
    const updatedVault = await copierVaultService.syncCopierVaultFromChain(address);
    res.json({
      success: true,
      message: "Vault status synced from chain.",
      data: serializeBigInt(updatedVault),
    });
  } catch (error) {
    next(error);
  }
});

// ============================================
// GENERIC VAULT ROUTES
// ============================================

/**
 * GET /api/vaults/:vaultAddress
 * Get vault details by its PDA. Determines if it's a master or copier vault.
 */
router.get("/:vaultAddress", async (req, res, next) => {
  try {
    const { vaultAddress } = vaultAddressSchema.parse(req.params);

    let vault: any = await masterVaultService.getMasterVaultByPDA(vaultAddress);
    let vaultType = "master";

    if (!vault) {
      vault = await copierVaultService.getCopierVaultByPDA(vaultAddress);
      vaultType = "copier";
    }

    if (!vault) {
      throw new NotFoundError("Vault not found with the specified address.");
    }

    res.json({
      success: true,
      vaultType,
      data: serializeBigInt(vault),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

// ============================================
// VAULT ACTIVITY ROUTES
// ============================================

/**
 * GET /api/vaults/:vaultAddress/max-withdrawable
 * Calculate the max SOL withdrawable from a vault (Total - Rent - Fee).
 */
router.get("/:vaultAddress/max-withdrawable", async (req, res, next) => {
  try {
    const { vaultAddress } = vaultAddressSchema.parse(req.params);
    const vaultPubkey = new PublicKey(vaultAddress);

    const program = solanaService.getProgram();

    // 1. Fetch on-chain state to get the true balance tracked by the smart contract.
    let trueBalanceLamports = 0;
    try {
      // First try to fetch as a CopierVault
      const copierVault = await program.account.copierVault.fetch(vaultPubkey);
      trueBalanceLamports = copierVault.balance.toNumber();
    } catch (e: any) {
      if (
        e?.message?.includes("Account does not exist") ||
        e?.message?.includes("Invalid account discriminator")
      ) {
        try {
          // If not a CopierVault, try MasterExecutionVault
          const masterVault = await program.account.masterExecutionVault.fetch(vaultPubkey);
          trueBalanceLamports = masterVault.navLamports.toNumber();
        } catch (masterErr: any) {
          if (masterErr?.message?.includes("429 Too Many Requests")) {
            const err = new Error("Helius rate limit exceeded");
            (err as any).statusCode = 429;
            throw err;
          }
          const err = new Error("Vault not found or invalid type");
          (err as any).cause = masterErr;
          throw err;
        }
      } else if (e?.message?.includes("429 Too Many Requests")) {
        const err = new Error("Helius rate limit exceeded");
        (err as any).statusCode = 429;
        throw err;
      } else {
        throw e;
      }
    }

    const maxWithdrawable = trueBalanceLamports;

    res.json({
      success: true,
      maxWithdrawable: maxWithdrawable / 1e9,
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/vaults/:vaultAddress/activities
 * Get recent vault activities (events) for a specific vault.
 * Limited to 15 most recent events by default.
 */
router.get("/:vaultAddress/activities", async (req, res, next) => {
  try {
    const { vaultAddress } = vaultAddressSchema.parse(req.params);
    const limit = Math.min(parseInt(req.query.limit as string) || 15, 15);

    // Check cache first
    const cacheKey = cachingService.buildKey("vault-activities", vaultAddress, limit);
    const cached = await cachingService.get<any>(cacheKey);
    if (cached.cached && cached.data) {
      res.setHeader("X-Cache", "HIT");
      return res.json({ success: true, data: cached.data, cached: true });
    }

    const activities = await prisma.vaultEvent.findMany({
      where: { vaultAddress },
      orderBy: { timestamp: "desc" },
      take: limit,
    });

    await cachingService.set(cacheKey, activities, CACHE_TTL.VAULT_ACTIVITIES || 15);
    res.setHeader("X-Cache", "MISS");
    res.json({
      success: true,
      data: serializeBigInt(activities),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

export default router;
