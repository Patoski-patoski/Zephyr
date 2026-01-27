import express from "express";
import { z } from 'zod';
import { PublicKey } from "@solana/web3.js";

import { prisma } from "../database/client";

import { authenticate, requireOwnership } from "../middleware/auth";
import { calculatePnL, syncVaultFromChain } from "../services/vault";

import {
  getVaultAccount,
  getVaultPDA,
  getBalance 
} from "../services/solana";
import {
  BadRequestError,
  UnauthorizedError,
  NotFoundError
} from "../utils/errors/ApiError";
import {
  vaultAddressSchema, 
  vaultInitializeSchema,
  listVaultsSchema,
  vaultConfirmSchema } from "./schema";
import { serializeBigInt } from "../utils/serialization";

const router = express.Router();


/**
 * POST /api/vaults/initialize
 * Prepare vault initialization data (returns PDA and params)
 * User will then sign transaction on client side to create vault
 * PROTECTED ROUTE
 */

router.post("/initialize", authenticate, async (req, res, next) => {
  try {
    const { masterAddress, maxLossPct, maxTradeSizePct, maxDrawdownPct } =
      vaultInitializeSchema.parse(req.body);

    if (!req.user) {
      throw new UnauthorizedError("Authentication required");
    }

    // check of master user exists, create if not
    let master = await prisma.user.findUnique({
      where: { walletAddress: masterAddress },
    });

    if (!master) {
      master = await prisma.user.create({
        data: {
          walletAddress: masterAddress,
          displayName: `Trader_${masterAddress.slice(0, 5)}`,
        },
      });
    }

    // Derive vault PDA
    const copierPubKey = new PublicKey(req.user.walletAddress);
    const masterPubKey = new PublicKey(masterAddress);
    const [vaultPDA, bump] = getVaultPDA(copierPubKey, masterPubKey);

    // check if vault already exists on-chain
    const existingVault = await prisma.vault.findUnique({
      where: { vaultAddress: vaultPDA.toString() },
    });

    if (existingVault) {
      throw new BadRequestError("Vault already exists for this copier-master pair");
    }

    // return initialization data entry for frontend to create/sign transaction
    return res.json({
      success: true,
      data: {
        vaultAddress: vaultPDA.toString(),
        bump: bump,
        copierAddress: req.user.walletAddress,
        masterAddress: masterAddress,
        riskParams: {
          maxLossPct,
          maxTradeSizePct,
          maxDrawdownPct,
        },
      },
      message: "Sign transaction on frontend to initialize vault",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
        return next(new BadRequestError(error.issues.map(e => e.message).join(', ')));
    }
    console.error("Vault initialization error", (error as Error).message);
    next(error);
  }
});

/**
 * POST /api/vaults/confirm
 * Confirm vault creation after user has signed and sent transaction on-chain
 * PROTECTED ROUTE
 */
router.post("/confirm", authenticate, async (req, res, next) => {
  try {
    const { vaultAddress, signature } = vaultConfirmSchema.parse(req.body);

    // sync vault from on-chain to database
    const vault = await syncVaultFromChain(vaultAddress);

    return res.json({
      success: true,
      vault: serializeBigInt(vault), // Apply serialization
      signature,
      message: "Vault successfully created and synced from chain",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
        return next(new BadRequestError(error.issues.map(e => e.message).join(', ')));
    }
    console.error("Vault confirmation error", (error as Error).message);
    next(error);
  }
});

/**
 * GET /api/vaults
 * List all vaults (with filters)
 * PUBLic
 */

router.get("/", async (req, res, next) => {
  try {
    const { copier, master, limit, offset } = listVaultsSchema.parse(req.query);

    const filters: any = {};

    if (copier) {
      const copierUser = await prisma.user.findUnique({
        where: { walletAddress: copier },
      });
      if (copierUser) {
        filters.copierId = copierUser.id;
      }
    }

    if (master) {
      const masterUser = await prisma.user.findUnique({
        where: { walletAddress: master },
      });
      if (masterUser) {
        filters.masterId = masterUser.id;
      }
    }

    const vaults = await prisma.vault.findMany({
      where: filters,
      take: limit,
      skip: offset,
      include: {
        copier: {
          select: {
            walletAddress: true,
            displayName: true,
            avatar: true,
          },
        },
        master: {
          select: {
            walletAddress: true,
            displayName: true,
            avatar: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });
    console.log("Vaults retrieved from DB:", vaults);

    // Add PnL calculations
    const vaultsWithPnL = vaults.map((vault) => ({
      ...vault,
      pnl: calculatePnL(vault),
    }));

    res.json({
      success: true,
      vaults: serializeBigInt(vaultsWithPnL), // Apply serialization to the array
      pagination: {
        limit,
        offset,
        total: await prisma.vault.count({ where: filters }),
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
        return next(new BadRequestError(error.issues.map(e => e.message).join(', ')));
    }
    console.error("list vaults error", (error as Error).message);
    next(error);
  }
});

/**
 * GET /api/vaults/:address
 * Get vault details by address
 * PUBLIC
 */

router.get("/:address", async (req, res, next) => {
  try {
    const { address } = vaultAddressSchema.parse(req.params);

    // sync vault from blockchain first
    const vault = await syncVaultFromChain(address);

    // calculate PnL
    const pnl = calculatePnL(vault);

    res.json({
      success: true,
      vault: serializeBigInt({ // Apply serialization to the combined object
        ...vault,
        pnl,
      }),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
        return next(new BadRequestError(error.issues.map(e => e.message).join(', ')));
    }
    console.error("Get vault error", (error as Error).message);
    next(error);
  }
});

/**
 * GET /api/vaults/:address/balance
 * Get current vault balance from blockchain
 * PUBLIC
 */
router.get("/:address/balance", async (req, res, next) => {
  try {
    const { address } = vaultAddressSchema.parse(req.params);

    const balance = await getBalance(address);
    const vaultData = await getVaultAccount(address);

    if (!vaultData) {
      throw new NotFoundError("Vault not found");
    }

    res.json({
      success: true,
      balance: balance.toString(),
      balanceSOL: Number(balance) / 1e9, // converts lamports to SOL
      stats: serializeBigInt(vaultData.stats), // Apply serialization to stats
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
        return next(new BadRequestError(error.issues.map(e => e.message).join(', ')));
    }
    console.error("Get balance error", (error as Error).message);
    next(error);
  }
});

/**
 * POST /api/vaults/:address/sync
 * Manually sync vault from blockchain to database
 * PUBLIC (but could be rate-limited)
 */

router.post("/:address/sync", async (req, res, next) => {
  try {
    const { address } = vaultAddressSchema.parse(req.params);

    const vault = await syncVaultFromChain(address);
    const pnl = calculatePnL(vault);

    res.json({
      success: true,
      vault: serializeBigInt({ // Apply serialization to the combined object
        ...vault,
        message: "Vault synced successfully",
        pnl,
      }),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
        return next(new BadRequestError(error.issues.map(e => e.message).join(', ')));
    }
    console.error("Sync vault error", (error as Error).message);
    next(error);
  }
});

export default router;
