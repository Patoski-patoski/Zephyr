import express from "express";
import { PublicKey } from "@solana/web3.js";

import { prisma } from "../database/client";

import { authenticate, requireOwnership } from "../middleware/auth";
import { calculatePnL, syncVaultFromChain } from "../services/vault";
import { isValidPublicKey } from "../utils/auth";
import { getVaultAccount, getVaultPDA, getBalance } from "../services/solana";
import { off } from "node:cluster";
import { request } from "node:http";

const router = express.Router();

/**
 * POST /api/vaults/initialize
 * Prepare vault initialization data (returns PDA and params)
 * User will then sign transaction on client side to create vault
 * PROTECTED ROUTE
 */

router.post("/initialize", authenticate, async (req, res) => {
  try {
    const { masterAddress, maxLossPct, maxTradeSizePct, maxDrawdownPct } =
      req.body;

    if (!req.user) {
      return res.status(401).json({
        error: "Authentication required",
      });
    }

    // Validate inputs
    if (!masterAddress || !isValidPublicKey(masterAddress)) {
      return res.status(400).json({
        error: "Invalid master wallet Address",
      });
    }
    if (!maxLossPct || maxLossPct < 1 || maxLossPct > 100) {
      return res
        .json({
          error: "maxLossPct must be between 1 and 100",
        })
        .status(400);
    }

    if (!maxTradeSizePct || maxTradeSizePct < 1 || maxTradeSizePct > 100) {
      return res
        .json({
          error: "maxTradeSizePct must be between 1 and 100",
        })
        .status(400);
    }

    if (!maxDrawdownPct || maxDrawdownPct < 1 || maxDrawdownPct > 100) {
      return res
        .json({
          error: "maxDrawdownPct must be between 1 and 100",
        })
        .status(400);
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
      return res.status(400).json({
        error: "Vault already exists for this copier-master pair",
        vaultAddress: vaultPDA.toString(),
      });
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
      message: "Sign transaction on frongtend to initialize vault",
    });
  } catch (error) {
    console.error("Vault initialization error", (error as Error).message);
    res.status(500).json({
      error: "failed to prepare proper vault initialization data",
    });
  }
});

/**
 * POST /api/vaults/confirm
 * Confirm vault creation after user has signed and sent transaction on-chain
 * PROTECTED ROUTE
 */
router.post("/confirm", authenticate, async (req, res) => {
  try {
    const { vaultAddress, signature } = req.body;

    if (!vaultAddress || !isValidPublicKey(vaultAddress)) {
      return res.status(400).json({
        error: "Invalid vault address",
      });
    }

    if (!signature) {
      return res.status(400).json({
        error: "Transaction signature is required",
      });
    }

    // sync vault from on-chain to database
    const vault = await syncVaultFromChain(vaultAddress);

    return res.json({
      success: true,
      vault,
      signature,
      message: "Vault successfully created and synced from chain",
    });
  } catch (error) {
    console.error("Vault confirmation error", (error as Error).message);
    res.status(500).json({
      error: "Failed to confirm vault creation",
    });
  }
});

/**
 * GET /api/vaults
 * List all vaults (with filters)
 * PUBLic
 */

router.get("/", async (req, res) => {
  try {
    const { copier, master, limit = "20", offset = "0" } = req.query;

    const filters: any = {};

    if (copier && typeof copier === "string") {
      const copierUser = await prisma.user.findUnique({
        where: { walletAddress: copier },
      });
      if (copierUser) {
        filters.copierId = copierUser.id;
      }
    }

    if (master && typeof master === "string") {
      const masterUser = await prisma.user.findUnique({
        where: { walletAddress: master },
      });
      if (masterUser) {
        filters.masterId = masterUser.id;
      }
    }

    const vaults = await prisma.vault.findMany({
      where: filters,
      take: parseInt(limit as string),
      skip: parseInt(offset as string),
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

    // Add PnL calculations
    const vaultsWithPnL = vaults.map((vault) => ({
      ...vault,
      pnl: calculatePnL(vault),
    }));

    res.json({
      success: true,
      vaults: vaultsWithPnL,
      pagination: {
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
        total: await prisma.vault.count({ where: filters }),
      },
    });
  } catch (error) {
    console.error("list vaults error", (error as Error).message);
    res.status(400).json({
      error: "Failure to fetch vaults",
    });
  }
});

/**
 * GET /api/vaults/:address
 * Get vault details by address
 * PUBLIC
 */

router.get("/:address", async (req, res) => {
  try {
    const address = req.params.address;

    if (!isValidPublicKey) {
      return res.status(400).json({
        error: "Invalid vault address",
      });
    }

    // sync vault from blockchain first
    const vault = await syncVaultFromChain(address);

    // calculate PnL
    const pnl = calculatePnL(vault);

    res.json({
      success: true,
      vault: {
        ...vault,
        pnl,
      },
    });
  } catch (error) {
    console.error("Get vault error", (error as Error).message);
    res.status(400).json({
      error: "Vault not found",
    });
  }
});

/**
 * GET /api/vaults/:address/balance
 * Get current vault balance from blockchain
 * PUBLIC
 */
router.get("/:address/balance", async (req, res) => {
  try {
    const address = req.params.address;

    if (!isValidPublicKey(address)) {
      return res.status(400).json({
        error: "Invalid vault address",
      });
    }

    const balance = await getBalance(address);
    const vaultData = await getVaultAccount(address);

    if (!vaultData) {
      return res.status(404).json({
        error: "Vault not found",
      });
    }

    res.json({
      success: true,
      balance: balance.toString(),
      balanceSOL: balance / 1e9, // converts lamports to SOL
      stats: vaultData.stats,
    });
  } catch (error) {
    console.error("Get balance error", (error as Error).message);
    res.status(400).json({
      error: "Failed to fetch vault balance",
    });
  }
});

/**
 * POST /api/vaults/:address/sync
 * Manually sync vault from blockchain to database
 * PUBLIC (but could be rate-limited)
 */

router.post("/:address/sync", async (req, res) => {
  try {
    const address = req.params.address;

    if (!isValidPublicKey(address)) {
      return res.status(400).json({
        error: "Invalid vault address",
      });
    }

    const vault = await syncVaultFromChain(address);
    const pnl = calculatePnL(vault);

    res.json({
      success: true,
      vault: {
        ...vault,
        pnl,
      },
      message: "Vault synced successfully",
    });
  } catch (error) {
    console.error("Sync vault error", (error as Error).message);
    res.status(400).json({
      error: "Failed to sync vault",
    });
  }
});

export default router;
