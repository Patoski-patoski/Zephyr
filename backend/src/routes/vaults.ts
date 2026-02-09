import express from "express";
import { authenticate } from "../middleware/auth";
import { masterVaultService } from "../services/MasterVaultService";
import { copierVaultService } from "../services/CopierVaultService";
import { ForbiddenError, NotFoundError } from "../utils/errors/ApiError";
import { handleZodError } from "../utils/errors/zodError";
import {
  masterVaultCreateSchema,
  copierVaultCreateSchema,
  vaultAddressSchema
} from "./schema";
import { serializeBigInt } from "../utils/serialization";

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
    handleZodError(error, next);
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

    const copierVault = await copierVaultService.createCopierVault(
      copierWallet,
      masterWallet,
      riskParams,
      customName
    );

    res.status(201).json({
      success: true,
      message: "Copier Vault created successfully.",
      data: serializeBigInt(copierVault),
    });
  } catch (error) {
    handleZodError(error, next);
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


// ============================================
// GENERIC VAULT ROUTES
// ============================================

/**
 * GET /api/vaults/:address
 * Get vault details by its PDA. Determines if it's a master or copier vault.
 */
router.get("/:address", async (req, res, next) => {
    try {
      const { address } = vaultAddressSchema.parse(req.params);
  
      let vault: any = await masterVaultService.getMasterVaultByPDA(address);
      let vaultType = "master";
  
      if (!vault) {
        vault = await copierVaultService.getCopierVaultByPDA(address);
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
        handleZodError(error, next);
        next(error);
    }
  });

export default router;

