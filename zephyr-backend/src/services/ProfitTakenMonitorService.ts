// backend/src/services/ProfitTakeMonitorService.ts
//
// Polls Pyth Hermes every 15 seconds for asset prices.
// When a master vault's position crosses its take_profit_trigger_bps threshold,
// submits trigger_profit_take on-chain, then executes the Jupiter swap.

import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { Program, BN, AnchorProvider, Wallet } from "@coral-xyz/anchor";
import * as bs58 from "bs58";

import { prisma } from "@zephyr/db";
import { fetchPythPrice } from "@zephyr/core";
import { jupiterService } from "./JupiterService";
import { solanaService } from "@zephyr/core";
import { cachingService } from "./RedisCachingService";
import { IDL, Zephyr } from "@zephyr/program";

import { logger } from "@zephyr/core";

const log = logger.child({ module: "ProfitTakenMonitorService" });

// ─────────────────────────────────────────────
// Pyth feed IDs for devnet
// ─────────────────────────────────────────────
// Add more as needed. Keys are token mint addresses (devnet),
// values are Pyth price feed IDs.
const FEED_ID_MAP: Record<string, string> = {
  // SOL/USD  (using So11111111111111111111111111111111111111112 as SOL mint)
  So11111111111111111111111111111111111111112:
    "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  // BTC/USD  (devnet wrapped BTC mint — replace with real mint if different)
  "9n4nbM75f5Ui33ZbPYXn59EwSgE8CGsHtAeTH5YFeJ9E":
    "0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
};

const POLL_INTERVAL_MS = 60_000; // 60 seconds (was 15s — too aggressive for free-tier RPC)

// -------------------------------
// ProfitTakenMonitorService
// -------------------------------

class ProfitTakeMonitorService {
  private connection: Connection;
  private program: Program<Zephyr> | null = null;
  private executorKeypair: Keypair | null = null;
  private isRunning: boolean = false;
  private poolTimer: ReturnType<typeof setInterval> | null = null;
  public enabled: boolean = false;

  constructor() {
    const rpcUrl = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
    this.connection = new Connection(rpcUrl, "confirmed");

    const rawKey = process.env.EXECUTOR_PRIVATE_KEY;
    if (!rawKey) {
      log.warn(
        "EXECUTOR_PRIVATE_KEY not set — ProfitTakeMonitorService disabled. " +
          "Automated profit-taking will not run.",
      );
      return;
    }

    this.executorKeypair = Keypair.fromSecretKey(bs58.default.decode(rawKey));

    const wallet = new Wallet(this.executorKeypair);
    const provider = new AnchorProvider(this.connection, wallet, {
      commitment: "confirmed",
    });
    this.program = new Program<Zephyr>(IDL as any, provider);
    this.enabled = true;

    log.info("ProfitTakeMonitorService initialized", {
      executor: this.executorKeypair.publicKey.toBase58(),
    });
  }

  // ---------- Lifecycle -------------------

  public start(): void {
    if (!this.enabled) {
      log.warn("ProfitTakeMonitorService disabled — skipping start");
      return;
    }
    if (this.isRunning) {
      log.warn("ProfitTakeMonitorService already running");
      return;
    }
    this.isRunning = true;
    log.info(`🔍 ProfitTakeMonitorService starting (poll every ${POLL_INTERVAL_MS / 1000}s)`);

    // Run immediately then on interval
    this.poll().catch((err) =>
      log.error("Initial pool error", {
        message: err.message,
        code: err.code,
        meta: err.meta,
      }),
    );
    this.poolTimer = setInterval(() => {
      this.poll().catch((err) =>
        log.error("Pool error", {
          message: err.message,
          code: err.code,
          meta: err.meta,
        }),
      );
    }, POLL_INTERVAL_MS);
  }

  public stop(): void {
    this.isRunning = false;
    if (this.poolTimer) {
      clearInterval(this.poolTimer);
      this.poolTimer = null;
    }
    log.info("🛑 ProfitTakeMonitorService stopped");
  }

  private async poll(): Promise<void> {
    if (!this.isRunning) return;

    // 1. Poll Master Vaults for Profit-Take
    const masterVaults = await prisma.masterExecutionVault.findMany({
      where: {
        isPaused: false,
        takeProfitTriggerBps: { gt: 0 },
        takeProfitSellBps: { gt: 0 },
      },
      select: {
        vaultPda: true,
        masterWallet: true,
        takeProfitSellBps: true,
        takeProfitTriggerBps: true,
      },
    });

    if (masterVaults.length > 0) {
      log.debug(`Polling ${masterVaults.length} master vault(s) for profit-take`);
      for (const vault of masterVaults) {
        try {
          await this.checkMasterVault(vault);
        } catch (err: any) {
          log.error("Error checking master vault", { vaultPda: vault.vaultPda, err: err.message });
        }
      }
    }

    // 2. Poll Copier Vaults for Stop-Loss
    const copierVaults = await prisma.copierVault.findMany({
      where: {
        isPaused: false,
        stopLossTriggerBps: { gt: 0 },
        stopLossSellBps: { gt: 0 },
      },
      select: {
        vaultPda: true,
        copierWallet: true,
        stopLossTriggerBps: true,
        stopLossSellBps: true,
      },
    });

    if (copierVaults.length > 0) {
      log.debug(`Polling ${copierVaults.length} copier vault(s) for stop-loss`);
      for (const vault of copierVaults) {
        try {
          await this.checkCopierVault(vault);
        } catch (err: any) {
          log.error("Error checking copier vault", { vaultPda: vault.vaultPda, err: err.message });
        }
      }
    }
  }

  // ── Per-vault logic ──────────────────────────

  private async checkMasterVault(vault: {
    vaultPda: string;
    masterWallet: string;
    takeProfitTriggerBps: number;
    takeProfitSellBps: number;
  }): Promise<void> {
    const onChain = await this.fetchOnChainMasterVault(vault.vaultPda);
    if (!onChain) return;

    // Multi-position migration: iterate over active_positions[] and
    // find the first eligible slot. The on-chain trigger_profit_take
    // instruction takes a `target_mint` arg so we know which slot to
    // operate on. Trigger fires once per slot that crosses the threshold.
    const slots: Array<{
      assetMint: { toString: () => string };
      state: unknown;
      entryPrice: { toString: () => string };
      profitTaken: boolean;
    }> = onChain.activePositions ?? [];

    for (const slot of slots) {
      if (!slot) continue;
      const isClosed =
        slot.state && typeof slot.state === "object" && "closed" in (slot.state as object);
      if (isClosed || slot.profitTaken) continue;

      const assetMintStr = slot.assetMint.toString();

      // Guard against old account layouts: deserializing a legacy vault with
      // the current layout yields a garbage asset_mint that isn't a valid
      // PublicKey. Skip the slot instead of crashing the whole poll.
      let assetMintPubkey: PublicKey;
      try {
        assetMintPubkey = new PublicKey(assetMintStr);
      } catch {
        log.warn("Skipping slot with invalid asset mint (likely old account layout)", {
          vaultPda: vault.vaultPda,
          assetMint: assetMintStr,
        });
        continue;
      }

      const entryPrice: bigint = BigInt(slot.entryPrice.toString());
      const currentPrice = await this.getCurrentPrice(assetMintPubkey.toBase58());
      if (!currentPrice || currentPrice <= entryPrice) continue;

      const profitBps = ((currentPrice - entryPrice) * 10_000n) / entryPrice;
      if (profitBps < BigInt(vault.takeProfitTriggerBps)) continue;

      log.info("🎯 Master Profit-take threshold crossed!", {
        vaultPda: vault.vaultPda,
        assetMint: assetMintPubkey.toBase58(),
        profitBps: profitBps.toString(),
      });
      await this.submitMasterTrigger(vault.vaultPda, assetMintPubkey.toBase58(), currentPrice);
    }
  }

  private async checkCopierVault(vault: {
    vaultPda: string;
    copierWallet: string;
    stopLossTriggerBps: number;
    stopLossSellBps: number;
  }): Promise<void> {
    const onChain = await this.fetchOnChainCopierVault(vault.vaultPda);
    if (!onChain) return;

    // Multi-position migration: iterate over active_positions[].
    if (onChain.stopLossTriggered) return;

    const slots: Array<{
      assetMint: { toString: () => string };
      state: unknown;
      entryPrice: { toString: () => string };
      profitTaken: boolean;
    }> = onChain.activePositions ?? [];

    for (const slot of slots) {
      if (!slot) continue;
      const isClosed =
        slot.state && typeof slot.state === "object" && "closed" in (slot.state as object);
      if (isClosed || slot.profitTaken) continue;

      const assetMintStr = slot.assetMint.toString();

      // Guard against old account layouts (same as master path)
      let assetMintPubkey: PublicKey;
      try {
        assetMintPubkey = new PublicKey(assetMintStr);
      } catch {
        log.warn("Skipping slot with invalid asset mint (likely old account layout)", {
          vaultPda: vault.vaultPda,
          assetMint: assetMintStr,
        });
        continue;
      }

      const entryPrice: bigint = BigInt(slot.entryPrice.toString());
      const currentPrice = await this.getCurrentPrice(assetMintPubkey.toBase58());
      if (!currentPrice || currentPrice >= entryPrice) continue;

      const lossBps = ((entryPrice - currentPrice) * 10_000n) / entryPrice;
      if (lossBps < BigInt(vault.stopLossTriggerBps)) continue;

      log.info("🛑 Copier Stop-loss threshold crossed!", {
        vaultPda: vault.vaultPda,
        assetMint: assetMintPubkey.toBase58(),
        lossBps: lossBps.toString(),
      });
      await this.submitCopierTrigger(vault.vaultPda, assetMintPubkey.toBase58(), currentPrice);
    }
  }

  private async getCurrentPrice(tokenMint?: string): Promise<bigint | null> {
    const feedId =
      FEED_ID_MAP[tokenMint ?? ""] ?? FEED_ID_MAP["So11111111111111111111111111111111111111112"];
    try {
      const oraclePrice = await fetchPythPrice(feedId);
      return oraclePrice.microUsd;
    } catch {
      return null;
    }
  }

  // ── On-chain interactions ────────────────────

  private async fetchOnChainMasterVault(vaultPda: string): Promise<any | null> {
    try {
      return await this.program.account.masterExecutionVault.fetch(new PublicKey(vaultPda));
    } catch {
      return null;
    }
  }

  private async fetchOnChainCopierVault(vaultPda: string): Promise<any | null> {
    try {
      return await this.program.account.copierVault.fetch(new PublicKey(vaultPda));
    } catch {
      return null;
    }
  }

  private async submitMasterTrigger(
    vaultPda: string,
    targetMint: string,
    oraclePriceMicroUsd: bigint,
  ): Promise<void> {
    try {
      const masterVaultPubkey = new PublicKey(vaultPda);
      const targetMintPubkey = new PublicKey(targetMint);
      const [configPda] = await solanaService.getConfigPDA();

      // Derive tier_config PDA (seed: b"tier_config")
      const [tierConfigPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("tier_config")],
        this.program.programId,
      );

      // Fetch on-chain config to get fee_wallet
      let feeWallet: PublicKey;
      try {
        const configAccount = await this.program.account.config.fetch(configPda);
        const feeWalletRaw = (configAccount as any).feeWallet;
        feeWallet = feeWalletRaw instanceof PublicKey ? feeWalletRaw : new PublicKey(feeWalletRaw);
      } catch (err: any) {
        log.error("Failed to fetch fee wallet from on-chain config", {
          vaultPda,
          err: err.message,
        });
        return;
      }

      const signature = await this.program.methods
        .triggerProfitTake(targetMintPubkey, new BN(oraclePriceMicroUsd.toString()))
        .accountsPartial({
          executor: this.executorKeypair.publicKey,
          masterVault: masterVaultPubkey,
          config: configPda,
          tierConfig: tierConfigPda,
          platformFeeWallet: feeWallet,
          systemProgram: "11111111111111111111111111111111111111111",
        })
        .signers([this.executorKeypair])
        .rpc({ commitment: "confirmed" });

      log.info("✅ master trigger_profit_take submitted", { signature, vaultPda, targetMint });
      await this.executePostTriggerSwap(vaultPda, "MASTER", signature, targetMint);
    } catch (error: any) {
      log.error("master trigger_profit_take failed", { vaultPda, targetMint, err: error.message });
    }
  }

  private async submitCopierTrigger(
    vaultPda: string,
    targetMint: string,
    oraclePriceMicroUsd: bigint,
  ): Promise<void> {
    try {
      const copierVaultPubkey = new PublicKey(vaultPda);
      const targetMintPubkey = new PublicKey(targetMint);
      const [riskConfigPda] = await solanaService.getRiskConfigPDA();

      const signature = await this.program.methods
        .triggerStopLoss(targetMintPubkey, new BN(oraclePriceMicroUsd.toString()))
        .accountsPartial({
          executor: this.executorKeypair.publicKey,
          copierVault: copierVaultPubkey,
          riskConfig: riskConfigPda,
          systemProgram: "11111111111111111111111111111111111111111",
        })
        .signers([this.executorKeypair])
        .rpc({ commitment: "confirmed" });

      log.info("✅ copier trigger_stop_loss submitted", { signature, vaultPda, targetMint });
      await this.executePostTriggerSwap(vaultPda, "COPIER", signature, targetMint);
    } catch (error: any) {
      log.error("copier trigger_stop_loss failed", { vaultPda, targetMint, err: error.message });
    }
  }

  private async executePostTriggerSwap(
    vaultPda: string,
    vaultType: "MASTER" | "COPIER",
    triggerSignature: string,
    targetMint: string,
  ): Promise<void> {
    try {
      let sellQuantity: bigint = 0n;
      const targetAssetMint: string = targetMint;
      const SOL_MINT = "So11111111111111111111111111111111111111112";
      const USDC_MINT_DEVNET = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

      // Multi-position migration: look up the slot for `targetMint` in the
      // vault's active_positions[] to compute the sell quantity, instead of
      // the single `currentPosition` field.
      if (vaultType === "MASTER") {
        const onChain = await this.fetchOnChainMasterVault(vaultPda);
        const vaultDb = await prisma.masterExecutionVault.findUnique({
          where: { vaultPda },
          select: { takeProfitSellBps: true },
        });
        if (!onChain || !vaultDb) return;
        const targetSlot = (
          onChain.activePositions as Array<{
            assetMint: { toString: () => string };
            size: { toString: () => string };
          }>
        ).find((s) => s.assetMint.toString() === targetAssetMint);
        if (!targetSlot) return;
        const remainingSize: bigint = BigInt(targetSlot.size.toString());
        const sellBps = BigInt(vaultDb.takeProfitSellBps);
        sellQuantity = (remainingSize * sellBps) / (10_000n - sellBps);
      } else {
        const onChain = await this.fetchOnChainCopierVault(vaultPda);
        const vaultDb = await prisma.copierVault.findUnique({
          where: { vaultPda },
          select: { stopLossSellBps: true },
        });
        if (!onChain || !vaultDb) return;
        const targetSlot = (
          onChain.activePositions as Array<{
            assetMint: { toString: () => string };
            size: { toString: () => string };
          }>
        ).find((s) => s.assetMint.toString() === targetAssetMint);
        if (!targetSlot) return;
        const remainingSize: bigint = BigInt(targetSlot.size.toString());
        const sellBps = BigInt(vaultDb.stopLossSellBps);
        sellQuantity = (remainingSize * sellBps) / (10_000n - sellBps);
      }

      if (sellQuantity === 0n) {
        log.warn("Sell quantity is 0, skipping Jupiter swap", { vaultPda });
        return;
      }

      log.info(`Executing Jupiter ${vaultType} swap`, {
        vaultPda,
        sellQuantity: sellQuantity.toString(),
      });

      const fillSummary = await jupiterService.executeWithRetry(
        SOL_MINT,
        USDC_MINT_DEVNET,
        sellQuantity,
        this.executorKeypair,
      );

      await this.recordTriggerTrade(
        vaultPda,
        vaultType,
        SOL_MINT,
        USDC_MINT_DEVNET,
        fillSummary.totalInputConsumed,
        fillSummary.totalOutputReceived,
        fillSummary.signatures,
        triggerSignature,
      );
    } catch (error) {
      log.error("Post-trigger swap failed", { vaultPda, err: error.message });
    }
  }

  private async recordTriggerTrade(
    vaultPda: string,
    vaultType: "MASTER" | "COPIER",
    tokenIn: string,
    tokenOut: string,
    amountInRaw: bigint,
    amountOutRaw: bigint,
    signatures: string[],
    triggerSignature: string,
  ): Promise<void> {
    try {
      const primarySig = signatures[0] ?? triggerSignature;
      const extraSigs = signatures.slice(1);

      let masterExecutionVaultId: string | undefined;
      let copierVaultId: string | undefined;

      if (vaultType === "MASTER") {
        const masterVaultRecord = await prisma.masterExecutionVault.findUnique({
          where: { vaultPda },
          select: { id: true },
        });
        if (masterVaultRecord) masterExecutionVaultId = masterVaultRecord.id;
      } else {
        const copierVaultRecord = await prisma.copierVault.findUnique({
          where: { vaultPda },
          select: { id: true },
        });
        if (copierVaultRecord) copierVaultId = copierVaultRecord.id;
      }

      await prisma.trade.create({
        data: {
          signature: primarySig,
          vaultPda,
          vaultType,
          masterExecutionVaultId,
          copierVaultId,
          tokenIn,
          tokenOut,
          amountInRaw,
          amountOutRaw,
          amountInDecimal: Number(amountInRaw) / 1e9,
          amountOutDecimal: Number(amountOutRaw) / 1e6,
          slippage: 0.5,
          status: "CONFIRMED",
          errorMessage:
            extraSigs.length > 0 ? `Partial fill retry sigs: ${extraSigs.join(", ")}` : null,
        },
      });

      log.info("Trigger trade recorded in DB", { signature: primarySig, vaultType });
      await cachingService.invalidateTrades();
    } catch (error) {
      log.error("Failed to record trigger trade", { err: error.message });
    }
  }

  // - stats
  public async getStats(): Promise<{
    isRunning: boolean;
    activeVaults: number;
    profitTakesExecuted: number;
  }> {
    try {
      const [activeVaults, profitTakesExecuted] = await Promise.all([
        prisma.masterExecutionVault.count({
          where: { isPaused: false, takeProfitTriggerBps: { gt: 0 } },
        }),
        prisma.trade.count({
          where: {
            vaultType: "MASTER",
            status: "CONFIRMED",
            errorMessage: { contains: "Partial fill" },
          },
        }),
      ]);
      return { isRunning: this.isRunning, activeVaults, profitTakesExecuted };
    } catch {
      return { isRunning: this.isRunning, activeVaults: 0, profitTakesExecuted: 0 };
    }
  }
}

export const profitTakeMonitorService = new ProfitTakeMonitorService();
