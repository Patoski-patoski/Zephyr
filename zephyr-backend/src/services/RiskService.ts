// backend/src/services/RiskService.ts
//
// Week 7: Risk service — builds transactions and fetches on-chain risk data.
//
// Responsibilities:
//   - Build update_risk_params, pause_copying, resume_copying transactions
//   - Fetch vault state and compute risk metrics
//   - Fetch and normalize protocol RiskConfig
//   - Listen for StopLossTriggeredEvent and EmergencyWithdrawEvent

import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { solanaService } from "@zephyr/core";
import { copierVaultService } from "./CopierVaultService";
import { logger } from "@zephyr/core";
import { NotFoundError, BadRequestError } from "@zephyr/core";
import { fetchPythPrice } from "@zephyr/core";

const log = logger.child({ module: "RiskService" });

interface UpdateRiskParamsArgs {
  vaultPda: string;
  copierWallet: string;
  stopLossTriggerBps: number;
  stopLossSellBps: number;
  dailyLossLimitBps: number;
}

interface PauseResumeArgs {
  vaultPda: string;
  copierWallet: string;
}

class RiskService {
  /**
   * Build an update_risk_params transaction.
   * Caller must sign and broadcast.
   */
  async buildUpdateRiskParamsTx(args: UpdateRiskParamsArgs): Promise<Transaction> {
    log.info("Building update_risk_params transaction", { vaultPda: args.vaultPda });

    const connection = solanaService.getConnection();
    const program = solanaService.getProgram();

    const vaultPubkey = new PublicKey(args.vaultPda);
    const copierPubkey = new PublicKey(args.copierWallet);
    const [riskConfigPda] = await solanaService.getRiskConfigPDA();

    const ix: TransactionInstruction = await program.methods
      .updateRiskParams(
        null, // new_risk_params (RiskParams struct) - passing null to not update it here
        args.stopLossTriggerBps > 0 ? args.stopLossTriggerBps : null,
        args.stopLossSellBps > 0 ? args.stopLossSellBps : null,
        args.dailyLossLimitBps > 0 ? args.dailyLossLimitBps : null,
      )
      .accountsPartial({
        copier: copierPubkey,
        copierVault: vaultPubkey,
        riskConfig: riskConfigPda,
      })
      .instruction();

    const tx = new Transaction().add(ix);
    tx.feePayer = copierPubkey;
    const { blockhash } = await connection.getLatestBlockhash();
    tx.recentBlockhash = blockhash;
    return tx;
  }

  /**
   * Build a pause_copying transaction.
   */
  async buildPauseCopyingTx(args: PauseResumeArgs): Promise<Transaction> {
    log.info("Building pause_copying transaction", { vaultPda: args.vaultPda });

    const connection = solanaService.getConnection();
    const program = solanaService.getProgram();

    const vaultPubkey = new PublicKey(args.vaultPda);
    const copierPubkey = new PublicKey(args.copierWallet);

    const ix: TransactionInstruction = await program.methods
      .pauseCopying()
      .accountsPartial({
        copier: copierPubkey,
        copierVault: vaultPubkey,
      })
      .instruction();

    const tx = new Transaction().add(ix);
    tx.feePayer = copierPubkey;
    const { blockhash } = await connection.getLatestBlockhash();
    tx.recentBlockhash = blockhash;
    return tx;
  }

  /**
   * Build a resume_copying transaction.
   */
  async buildResumeCopyingTx(args: PauseResumeArgs): Promise<Transaction> {
    log.info("Building resume_copying transaction", { vaultPda: args.vaultPda });

    const connection = solanaService.getConnection();
    const program = solanaService.getProgram();

    const vaultPubkey = new PublicKey(args.vaultPda);
    const copierPubkey = new PublicKey(args.copierWallet);

    const ix: TransactionInstruction = await program.methods
      .resumeCopying()
      .accountsPartial({
        copier: copierPubkey,
        copierVault: vaultPubkey,
      })
      .instruction();

    const tx = new Transaction().add(ix);
    tx.feePayer = copierPubkey;
    const { blockhash } = await connection.getLatestBlockhash();
    tx.recentBlockhash = blockhash;
    return tx;
  }

  /**
   * Compute current risk metrics for a vault.
   */
  async getRiskMetrics(vaultPda: string) {
    const vault = await copierVaultService.getCopierVaultByPDA(vaultPda);
    if (!vault) {
      throw new NotFoundError("Copier Vault not found");
    }

    // On-chain sync to get latest
    const onChain = await solanaService.getCopierVaultAccount(vaultPda);
    if (!onChain) {
      throw new NotFoundError("Copier Vault not found on-chain");
    }

    const balance = Number(onChain.balance);
    const totalDeposited = Number(onChain.totalDeposited);
    const highWaterMark = Number(onChain.highWaterMark);
    const dailyStartBalance = Number(onChain.dailyLossStartBalance);

    // PnL vs total deposits
    const pnlPct = totalDeposited > 0 ? ((balance - totalDeposited) / totalDeposited) * 100 : 0;

    // Drawdown from peak
    const drawdownFromPeakPct =
      highWaterMark > 0 ? ((highWaterMark - balance) / highWaterMark) * 100 : 0;

    // Daily loss rate
    let dailyLossRatePct = 0;
    if (dailyStartBalance > 0 && balance < dailyStartBalance) {
      dailyLossRatePct = ((dailyStartBalance - balance) / dailyStartBalance) * 100;
    }

    // Open position real-time PnL
    // Multi-position migration: aggregate unrealized PnL across all active
    // slots in `active_positions`. Each slot is a different asset; we sum
    // (currentPrice - entryPrice) * size for slots where size > 0 and
    // state != Closed.
    let openPositionPnl = 0;
    const activeSlots: Array<{ size: bigint; entryPrice: bigint; realizedProfit: bigint }> = [];
    const slots =
      (onChain.activePositions as
        | Array<{
            state: unknown;
            size: { toString: () => string };
            entryPrice: { toString: () => string };
            realizedProfit: { toString: () => string };
          }>
        | undefined) ?? [];
    for (const slot of slots) {
      const isClosed =
        slot.state && typeof slot.state === "object" && "closed" in (slot.state as object);
      const size = BigInt(slot.size.toString());
      if (isClosed || size === 0n) continue;
      activeSlots.push({
        size,
        entryPrice: BigInt(slot.entryPrice.toString()),
        realizedProfit: BigInt(slot.realizedProfit.toString()),
      });
    }

    if (activeSlots.length > 0) {
      try {
        // Fetch current price for real-time unrealized PnL. The slot's
        // mint is not in the on-chain payload here, so we fall back to the
        // SOL feed (the largest position for most vaults). Per-asset oracle
        // pricing is handled by the analytics pipeline; this is a
        // best-effort live metric.
        const SOL_FEED_ID = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
        const oracleData = await fetchPythPrice(SOL_FEED_ID);
        const currentPrice = Number(oracleData.microUsd);
        openPositionPnl = activeSlots.reduce((sum, slot) => {
          const entryPrice = Number(slot.entryPrice);
          return sum + ((currentPrice - entryPrice) * Number(slot.size)) / 1_000_000;
        }, 0);
      } catch {
        log.warn("Failed to fetch live price for metrics, falling back to realized profit only", {
          vaultPda,
        });
        openPositionPnl = activeSlots.reduce(
          (sum, slot) => sum + Number(slot.realizedProfit) / 1_000_000,
          0,
        );
      }
    }

    // Breach flags
    const dailyLossLimitBps = onChain.dailyLossLimitBps;
    const dailyLossBps =
      dailyStartBalance > 0
        ? ((dailyStartBalance - Math.min(balance, dailyStartBalance)) / dailyStartBalance) * 10_000
        : 0;

    const breaches = {
      dailyLossLimitBreached: dailyLossLimitBps > 0 && dailyLossBps >= dailyLossLimitBps,
      stopLossTriggered: onChain.stopLossTriggered,
    };

    return {
      vaultAddress: vaultPda,
      balance,
      totalDeposited,
      pnlPct: +pnlPct.toFixed(4),
      drawdownFromPeakPct: +drawdownFromPeakPct.toFixed(4),
      dailyLossRatePct: +dailyLossRatePct.toFixed(4),
      openPositionPnl,
      isPaused: onChain.isPaused,
      riskParams: {
        stopLossTriggerBps: onChain.stopLossTriggerBps,
        stopLossSellBps: onChain.stopLossSellBps,
        dailyLossLimitBps: onChain.dailyLossLimitBps,
        maxTradeSizePct: onChain.riskParams.maxTradeSizePct,
        maxLossPct: onChain.riskParams.maxLossPct,
        maxDrawdownPct: onChain.riskParams.maxDrawdownPct,
      },
      breaches,
    };
  }

  /**
   * Fetch and normalize the protocol-level RiskConfig.
   */
  async getProtocolRiskConfig() {
    const [riskConfigPda] = await solanaService.getRiskConfigPDA();
    const program = solanaService.getProgram();

    try {
      const config = await program.account.riskConfig.fetch(riskConfigPda);

      return {
        admin: config.admin.toBase58(),
        maxTradeSizePctCap: config.maxTradeSizeCapPct,
        maxDailyLossBpsCap: config.maxDailyLossBpsCap,
        maxStopLossBpsCap: config.maxStopLossBpsCap,
        emergencyRiskOverride: config.emergencyRiskOverride,
        globalPause: config.globalPause,
        updatedAt: new Date(Number(config.updatedAt) * 1000).toISOString(),
      };
    } catch (error) {
      log.error("Failed to fetch protocol risk config", error);
      throw new BadRequestError("Protocol risk config not initialized");
    }
  }

  /**
   * Start listening for on-chain risk events.
   */
  public async startRiskEventListeners(program: any): Promise<void> {
    program.addEventListener("StopLossTriggeredEvent", async (event: any) => {
      log.info("🎯 StopLossTriggeredEvent received", {
        vault: event.copierVault.toBase58(),
        positionId: event.positionId.toString(),
      });
      // Sync DB state
      await copierVaultService.syncCopierVaultFromChain(event.copierVault.toBase58());
    });

    program.addEventListener("EmergencyWithdrawEvent", async (event: any) => {
      log.info("🚨 EmergencyWithdrawEvent received", {
        vault: event.copierVault.toBase58(),
        amount: event.amountWithdrawn.toString(),
      });
      // Sync DB state
      await copierVaultService.syncCopierVaultFromChain(event.copierVault.toBase58());
    });

    log.info("✅ Risk event listeners registered.");
  }
}

export const riskService = new RiskService();
