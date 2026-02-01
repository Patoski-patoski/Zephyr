import express from "express";
import { PublicKey } from "@solana/web3.js";

import { prisma } from "../database/client";

import { authenticate } from "../middleware/auth";
import { syncLimiter, walletAddressLimiter } from "../middleware/rateLimiter";
import { calculatePnL, syncVaultFromChain } from "../services/vault";
import { getVaultAccount, getVaultPDA, getBalance } from "../services/solana";

import {
  BadRequestError,
  UnauthorizedError,
  NotFoundError,
} from "../utils/errors/ApiError";

import { handleZodError } from "../utils/errors/zodError";

import {
  vaultAddressSchema,
  vaultInitializeSchema,
  vaultConfirmSchema,
  ListVaultsCursorQuery,
  listVaultsCursorSchema,
} from "./schema";
import { serializeBigInt } from "../utils/serialization";
import logger from "../config/logger";
import { nullable } from "zod";


const router = express.Router();

/**
 * POST /api/vaults/initialize
 * Prepare vault initialization data (returns PDA and params)
 * User will then sign transaction on client side to create vault
 * PROTECTED ROUTE
 */

router.post(
  "/initialize",
  authenticate,
  walletAddressLimiter,
  async (req, res, next) => {
    try {
      const { masterAddress, maxLossPct, maxTradeSizePct, maxDrawdownPct } =
        vaultInitializeSchema.parse(req.body);

      if (!req.user) {
        throw new UnauthorizedError("Authentication required");
      }
      if (req.user.walletAddress === masterAddress) {
        throw new BadRequestError("Copier and master wallet addresses cannot be the same")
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
        throw new BadRequestError(
          "Vault already exists for this copier-master pair",
        );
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
      handleZodError(error, next);
      next(error);
    }
  },
);

/**
 * POST /api/vaults/confirm
 * Confirm vault creation after user has signed and sent transaction on-chain
 * PROTECTED ROUTE
 */
router.post("/confirm", authenticate, async (req, res, next) => {
  try {
    const { vaultAddress, signature, customName } = vaultConfirmSchema.parse(req.body);

    // sync vault from on-chain to database
    const vault = await syncVaultFromChain(vaultAddress, customName);

    return res.json({
      success: true,
      vault: serializeBigInt(vault),
      signature,
      message: "Vault successfully created and synced from chain",
    });
  } catch (error) {
    handleZodError(error, next);
    logger.error("Vault confirmation error", (error as Error).message);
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
    const { copier, master, limit, cursor }: ListVaultsCursorQuery =
      listVaultsCursorSchema.parse(req.query);

    const where: any = {};

    if (copier) where.copier = { walletAddress: copier };
    if (master) where.master = { walletAddress: master };

    const vaults = await prisma.vault.findMany({
      where,
      take: limit + 1,

      ...(cursor && {
        cursor: {
          createdAt_id: {
            createdAt: cursor.createdAt,
            id: cursor.id,
          },
        },
        skip: 1,
      }),

      orderBy: [{ createdAt: "desc" }, { id: "desc" }],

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
    });

    logger.debug("Vaults retrieved from DB:", vaults);

    const hasNextPage = vaults.length > limit;
    const items = hasNextPage ? vaults.slice(0, limit) : vaults;
    const lastItem = items[items.length - 1];

    const nextCursor = hasNextPage
      ? {
          createdAt: lastItem.createdAt,
          id: lastItem.id,
        }
      : null;

    // Add PnL calculations
    const vaultsWithPnL = items.map((vault) => ({
      ...vault,
      pnl: calculatePnL(vault),
    }));

    res.json({
      success: true,
      vaults: serializeBigInt(vaultsWithPnL),
      pageinfo: {
        hasNextPage,
        nextCursor,
      },
    });
  } catch (error) {
    handleZodError(error, next);
    logger.error("list vaults error", (error as Error).message);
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

    const vault = await syncVaultFromChain(address);

    if (!vault) {
      throw new NotFoundError("Vault not found or failed to sync");
    }

    // calculate PnL
    const pnl = calculatePnL(vault);

    res.json({
      success: true,
      vault: serializeBigInt({
        ...vault,
        pnl,
      }),
    });
  } catch (error) {
    handleZodError(error, next);
    logger.error("Get vault error", (error as Error).message);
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
    handleZodError(error, next);
    logger.error("Get balance error", (error as Error).message);
    next(error);
  }
});

/**
 * POST /api/vaults/:address/sync
 * Manually sync vault from blockchain to database
 * PUBLIC (but could be rate-limited)
 */

router.post("/:address/sync", syncLimiter, async (req, res, next) => {
  try {
    const { address } = vaultAddressSchema.parse(req.params);

    const vault = await syncVaultFromChain(address);

    if (!vault) {
      throw new NotFoundError("Vault not found or failed to sync");
    }
    
    const pnl = calculatePnL(vault);

    res.json({
      success: true,
      vault: serializeBigInt({
        ...vault,
        message: "Vault synced successfully",
        pnl,
      }),
    });
  } catch (error) {
    handleZodError(error, next);
    logger.error("Sync vault error", (error as Error).message);
    next(error);
  }
});

/**
 * GET /api/vaults/limits
 * Gets the vault deposit limit
 */
router.get("/limits", (req, res) => {
  res.json({
    minDeposit: 0.01,
    maxDeposit: 1000,
    recommendedMin: 0.1,
    currency: "SOL"
  });
});
export default router;
