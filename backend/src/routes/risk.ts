// backend/src/routes/risk.ts
//
// Week 7: Risk management API endpoints.
//
// Routes:
//   PUT  /api/vaults/copier/:address/risk-params   — update stop-loss & daily loss limit
//   POST /api/vaults/copier/:address/pause         — manual pause
//   POST /api/vaults/copier/:address/resume        — manual resume
//   GET  /api/vaults/copier/:address/risk-metrics  — current risk metrics for a vault
//   GET  /api/config/risk                          — protocol-level RiskConfig

import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { riskService } from "../services/RiskService";
import { authenticate } from "../middleware/auth";
import { copierVaultService } from "../services/CopierVaultService";
import { ForbiddenError, NotFoundError } from "../utils/errors/ApiError";
import { handleZodError } from "../utils/errors/zodError";
import { serializeBigInt } from "../utils/serialization";

const router = Router();

// ── Schemas ───────────────────────────────────────────────────────────────────

const UpdateRiskParamsSchema = z.object({
  stopLossTriggerBps: z.number().int().min(0).max(10_000),
  stopLossSellBps: z.number().int().min(0).max(10_000),
  dailyLossLimitBps: z.number().int().min(0).max(10_000),
});

// ── PUT /api/vaults/copier/:address/risk-params ──────────────────────────────────────────

router.put(
  "/copier/:address/risk-params",
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = req.params;
      const copierWallet = req.user!.walletAddress;

      const { stopLossTriggerBps, stopLossSellBps, dailyLossLimitBps } =
        UpdateRiskParamsSchema.parse(req.body);

      const vault = await copierVaultService.getCopierVaultByPDA(address);
      if (!vault) {
        throw new NotFoundError("Copier Vault not found.");
      }

      if (vault.copierWallet !== copierWallet) {
        throw new ForbiddenError("Unauthorized: You do not own this vault.");
      }

      // Validate sell bps if trigger is set
      if (stopLossTriggerBps > 0 && stopLossSellBps === 0) {
        return res.status(400).json({
          success: false,
          message: "stopLossSellBps must be > 0 when stopLossTriggerBps is set",
        });
      }

      const tx = await riskService.buildUpdateRiskParamsTx({
        vaultPda: address,
        copierWallet,
        stopLossTriggerBps,
        stopLossSellBps,
        dailyLossLimitBps,
      });

      res.json({
        success: true,
        transaction: tx.serialize({ requireAllSignatures: false }).toString("base64"),
        message: "Risk parameters transaction built. Sign and send.",
      });
    } catch (error) {
      handleZodError(error, next);
      next(error);
    }
  },
);

// ── POST /api/vaults/copier/:address/pause ────────────────────────────────────────────────

router.post(
  "/copier/:address/pause",
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = req.params;
      const copierWallet = req.user!.walletAddress;

      const vault = await copierVaultService.getCopierVaultByPDA(address);
      if (!vault) throw new NotFoundError("Copier Vault not found.");
      if (vault.copierWallet !== copierWallet) throw new ForbiddenError("Unauthorized.");

      const tx = await riskService.buildPauseCopyingTx({ vaultPda: address, copierWallet });

      res.json({
        success: true,
        transaction: tx.serialize({ requireAllSignatures: false }).toString("base64"),
        message: "Pause transaction built. Sign and send.",
      });
    } catch (error) {
      next(error);
    }
  },
);

// ── POST /api/vaults/copier/:address/resume ───────────────────────────────────────────────

router.post(
  "/copier/:address/resume",
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = req.params;
      const copierWallet = req.user!.walletAddress;

      const vault = await copierVaultService.getCopierVaultByPDA(address);
      if (!vault) throw new NotFoundError("Copier Vault not found.");
      if (vault.copierWallet !== copierWallet) throw new ForbiddenError("Unauthorized.");

      const tx = await riskService.buildResumeCopyingTx({ vaultPda: address, copierWallet });

      res.json({
        success: true,
        transaction: tx.serialize({ requireAllSignatures: false }).toString("base64"),
        message: "Resume transaction built. Sign and send.",
      });
    } catch (error) {
      next(error);
    }
  },
);

// ── GET /api/vaults/copier/:address/risk-metrics ─────────────────────────────────────────

router.get(
  "/copier/:address/risk-metrics",
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { address } = req.params;
      const metrics = await riskService.getRiskMetrics(address);
      res.json({
        success: true,
        data: serializeBigInt(metrics),
      });
    } catch (error) {
      next(error);
    }
  },
);

// ── GET /api/config/risk ──────────────────────────────────────────────────────

router.get("/config/risk", async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const config = await riskService.getProtocolRiskConfig();
    res.json({
      success: true,
      data: serializeBigInt(config),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
