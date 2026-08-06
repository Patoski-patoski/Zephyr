// zephyr-backend/src/routes/admin.ts
//
// Admin-only routes for one-time program setup.
// These routes build unsigned transactions that the admin signs client-side.
//
// Routes:
//   POST /api/admin/init/all              — Build all 4 initialization txs in order
//   POST /api/admin/init/governance       — Build initialize_governance_config tx
//   POST /api/admin/init/config           — Build initialize_config tx
//   POST /api/admin/init/risk             — Build initialize_risk_config tx
//   POST /api/admin/init/tier             — Build initialize_tier_config tx
//

import { Router, Request, Response, NextFunction } from "express";
import { PublicKey, Transaction, SystemProgram } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { solanaService } from "@zephyr/core";
import { ForbiddenError, BadRequestError, logger } from "@zephyr/core";
import { handleZodError } from "../utils/errors/zodError";

const log = logger.child({ module: "adminRoutes" });
const router = Router();

// ─── Admin guard ─────────────────────────────────────────────────────────────

function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  const adminWallet = process.env.ADMIN_WALLET;
  if (!adminWallet) {
    return next(new ForbiddenError("Admin wallet not configured"));
  }
  if (req.user?.walletAddress !== adminWallet) {
    return next(new ForbiddenError("Admin access required"));
  }
  next();
}

// ─── Schemas ─────────────────────────────────────────────────────────────────

const initGovernanceSchema = z.object({
  emergencyAdmin: z.string(),
  timelockSeconds: z.number().int().min(0).default(0),
  upgradeAuthority: z.string().optional(),
});

const initConfigSchema = z.object({
  feeWallet: z.string(),
  platformFeeBps: z.number().int().min(0).max(10000).default(5000),
  traderFeeBps: z.number().int().min(0).max(10000).default(5000),
  maxSuccessFeeBps: z.number().int().min(0).max(10000).default(5000),
  maxVolumeFeeBps: z.number().int().min(0).max(10000).default(5000),
  minVolumeFeeBps: z.number().int().min(0).max(10000).default(50),
  atomicThreshold: z.number().int().min(0).default(25),
  slotGraceWindow: z.number().int().min(0).default(4),
  protocolVersion: z.number().int().min(1).default(1),
});

const initRiskSchema = z.object({
  maxDrawdownCapPct: z.number().int().min(0).max(100).default(80),
  maxTradeSizeCapPct: z.number().int().min(0).max(100).default(100),
  maxDailyLossBpsCap: z.number().int().min(0).max(10000).default(1000),
  maxStopLossBpsCap: z.number().int().min(0).max(10000).default(1000),
  minStopLossPct: z.number().int().min(0).max(100).default(10),
  minVaultDepositLamports: z.number().int().min(0).default(100_000_000),
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function buildInitTx(instructions: any[], feePayer: PublicKey) {
  const tx = new Transaction().add(...instructions);
  tx.feePayer = feePayer;
  return tx;
}

function txToBase64(tx: Transaction): string {
  return tx.serialize({ requireAllSignatures: false }).toString("base64");
}

// ─── POST /api/admin/init/governance ─────────────────────────────────────────
//
// Builds initialize_governance_config transaction.
// Must be the first initialization called on a fresh deployment.

router.post("/init/governance", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { emergencyAdmin, timelockSeconds, upgradeAuthority } = initGovernanceSchema.parse(
      req.body,
    );
    const adminPubkey = new PublicKey(req.user!.walletAddress);

    const program = solanaService.getProgram();
    const [governanceConfigPda] = solanaService.getGovernanceConfigPDA();

    const ix = await (program.methods as any)
      .initializeGovernanceConfig(
        new PublicKey(emergencyAdmin),
        new BN(timelockSeconds),
        new PublicKey(upgradeAuthority ?? adminPubkey.toBase58()),
      )
      .accountsPartial({
        authority: adminPubkey,
        governanceConfig: governanceConfigPda,
        systemProgram: SystemProgram.programId,
      })
      .instruction();

    const { blockhash } = await solanaService.getConnection().getLatestBlockhash();
    const tx = buildInitTx([ix], adminPubkey);
    tx.recentBlockhash = blockhash;

    res.json({
      success: true,
      message: "GovernanceConfig init tx built. Sign and broadcast to apply.",
      transaction: txToBase64(tx),
      governanceConfigPda: governanceConfigPda.toBase58(),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

// ─── POST /api/admin/init/config ─────────────────────────────────────────────
//
// Builds initialize_config transaction. Sets protocol fees and thresholds.

router.post("/init/config", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const {
      feeWallet,
      platformFeeBps,
      traderFeeBps,
      maxSuccessFeeBps,
      maxVolumeFeeBps,
      minVolumeFeeBps,
      atomicThreshold,
      slotGraceWindow,
      protocolVersion,
    } = initConfigSchema.parse(req.body);

    const adminPubkey = new PublicKey(req.user!.walletAddress);
    const program = solanaService.getProgram();
    const [configPda] = solanaService.getConfigPDA();

    const ix = await (program.methods as any)
      .initializeConfig(
        platformFeeBps,
        traderFeeBps,
        maxSuccessFeeBps,
        maxVolumeFeeBps,
        minVolumeFeeBps,
        new PublicKey(feeWallet),
        adminPubkey,
        atomicThreshold,
        slotGraceWindow,
        protocolVersion,
      )
      .accountsPartial({
        authority: adminPubkey,
        config: configPda,
        systemProgram: SystemProgram.programId,
      })
      .instruction();

    const { blockhash } = await solanaService.getConnection().getLatestBlockhash();
    const tx = buildInitTx([ix], adminPubkey);
    tx.recentBlockhash = blockhash;

    res.json({
      success: true,
      message: "Config init tx built. Sign and broadcast to apply.",
      transaction: txToBase64(tx),
      configPda: configPda.toBase58(),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

// ─── POST /api/admin/init/risk
//
// Builds initialize_risk_config transaction. Sets protocol risk caps.

router.post("/init/risk", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const {
      maxDrawdownCapPct,
      maxTradeSizeCapPct,
      maxDailyLossBpsCap,
      maxStopLossBpsCap,
      minStopLossPct,
      minVaultDepositLamports,
    } = initRiskSchema.parse(req.body);

    const adminPubkey = new PublicKey(req.user!.walletAddress);
    const program = solanaService.getProgram();
    const [riskConfigPda] = solanaService.getRiskConfigPDA();

    const ix = await (program.methods as any)
      .initializeRiskConfig(
        maxDrawdownCapPct,
        maxTradeSizeCapPct,
        maxDailyLossBpsCap,
        maxStopLossBpsCap,
        minStopLossPct,
        new BN(minVaultDepositLamports),
        adminPubkey,
      )
      .accountsPartial({
        authority: adminPubkey,
        riskConfig: riskConfigPda,
        systemProgram: SystemProgram.programId,
      })
      .instruction();

    const { blockhash } = await solanaService.getConnection().getLatestBlockhash();
    const tx = buildInitTx([ix], adminPubkey);
    tx.recentBlockhash = blockhash;

    res.json({
      success: true,
      message: "RiskConfig init tx built. Sign and broadcast to apply.",
      transaction: txToBase64(tx),
      riskConfigPda: riskConfigPda.toBase58(),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

// ─── POST /api/admin/init/tier
//
// Builds initialize_tier_config transaction. Sets 5-tier system thresholds.

router.post("/init/tier", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const { adminWallet } = req.body;
    if (!adminWallet) {
      return res.status(400).json({ error: "adminWallet is required" });
    }

    const program = solanaService.getProgram();
    const adminPubkey = new PublicKey(adminWallet);

    const [tierConfigPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("tier_config")],
      solanaService.getProgramId(),
    );

    const ix = await (program.methods as any)
      .initializeTierConfig(adminPubkey)
      .accountsPartial({
        authority: adminPubkey,
        tierConfig: tierConfigPda,
        systemProgram: SystemProgram.programId,
      })
      .instruction();

    const { blockhash } = await solanaService.getConnection().getLatestBlockhash();
    const tx = buildInitTx([ix], adminPubkey);
    tx.recentBlockhash = blockhash;

    res.json({
      success: true,
      message: "TierConfig init tx built. Sign and broadcast to apply.",
      transaction: txToBase64(tx),
      tierConfigPda: tierConfigPda.toBase58(),
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

// ─── POST /api/admin/init/all
//
// Builds all 4 initialization transactions in a single batch.
// The admin must sign and broadcast them in order.

router.post("/init/all", authenticate, requireAdmin, async (req, res, next) => {
  try {
    const {
      emergencyAdmin,
      timelockSeconds = 0,
      upgradeAuthority,
      feeWallet,
      platformFeeBps = 5000,
      traderFeeBps = 5000,
      maxSuccessFeeBps = 5000,
      maxVolumeFeeBps = 5000,
      minVolumeFeeBps = 50,
      atomicThreshold = 25,
      slotGraceWindow = 4,
      protocolVersion = 1,
      maxDrawdownCapPct = 80,
      maxTradeSizeCapPct = 100,
      maxDailyLossBpsCap = 1000,
      maxStopLossBpsCap = 1000,
      minStopLossPct = 10,
      minVaultDepositLamports = 100_000_000,
    } = req.body;

    if (!emergencyAdmin || !feeWallet) {
      throw new BadRequestError("emergencyAdmin and feeWallet are required");
    }

    const adminPubkey = new PublicKey(req.user!.walletAddress);
    const program = solanaService.getProgram();
    const programId = solanaService.getProgramId();
    const connection = solanaService.getConnection();

    const [governanceConfigPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("governance_config")],
      programId,
    );
    const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], programId);
    const [riskConfigPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("risk_config")],
      programId,
    );
    const [tierConfigPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("tier_config")],
      programId,
    );

    const instructions: any[] = [];

    // 1. Governance
    instructions.push(
      await (program.methods as any)
        .initializeGovernanceConfig(
          new PublicKey(emergencyAdmin),
          new BN(timelockSeconds),
          new PublicKey(upgradeAuthority ?? adminPubkey.toBase58()),
        )
        .accountsPartial({
          authority: adminPubkey,
          governanceConfig: governanceConfigPda,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    );

    // 2. Config
    instructions.push(
      await (program.methods as any)
        .initializeConfig(
          platformFeeBps,
          traderFeeBps,
          maxSuccessFeeBps,
          maxVolumeFeeBps,
          minVolumeFeeBps,
          new PublicKey(feeWallet),
          adminPubkey,
          atomicThreshold,
          slotGraceWindow,
          protocolVersion,
        )
        .accountsPartial({
          authority: adminPubkey,
          config: configPda,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    );

    // 3. Risk
    instructions.push(
      await (program.methods as any)
        .initializeRiskConfig(
          maxDrawdownCapPct,
          maxTradeSizeCapPct,
          maxDailyLossBpsCap,
          maxStopLossBpsCap,
          minStopLossPct,
          new BN(minVaultDepositLamports),
          adminPubkey,
        )
        .accountsPartial({
          authority: adminPubkey,
          riskConfig: riskConfigPda,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    );

    // 4. Tier
    instructions.push(
      await (program.methods as any)
        .initializeTierConfig(adminPubkey)
        .accountsPartial({
          authority: adminPubkey,
          tierConfig: tierConfigPda,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    );

    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
    const tx = buildInitTx(instructions, adminPubkey);
    tx.recentBlockhash = blockhash;

    log.info("Built full init batch", {
      admin: adminPubkey.toBase58(),
      governanceConfig: governanceConfigPda.toBase58(),
      config: configPda.toBase58(),
      riskConfig: riskConfigPda.toBase58(),
      tierConfig: tierConfigPda.toBase58(),
    });

    res.json({
      success: true,
      message: "All 4 init txs built. Sign and broadcast to apply. Must be done in order.",
      transaction: txToBase64(tx),
      lastValidBlockHeight,
      pdas: {
        governanceConfig: governanceConfigPda.toBase58(),
        config: configPda.toBase58(),
        riskConfig: riskConfigPda.toBase58(),
        tierConfig: tierConfigPda.toBase58(),
      },
    });
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

export default router;
