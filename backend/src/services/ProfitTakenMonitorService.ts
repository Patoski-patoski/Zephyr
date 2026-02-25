// backend/src/services/ProfitTakeMonitorService.ts
//
// Polls Pyth Hermes every 15 seconds for asset prices.
// When a master vault's position crosses its take_profit_trigger_bps threshold,
// submits trigger_profit_take on-chain, then executes the Jupiter swap.

import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { Program, BN, AnchorProvider, Wallet } from "@coral-xyz/anchor";
import * as bs58 from "bs58";

import { prisma } from "../database/client";
import { fetchPythPrice, microUsdToDisplay, OraclePrice } from "../utils/orcale";
import { jupiterService } from "./JupiterService";
import { Zephyr } from "../target/types/zephyr";
import IDL from "../target/idl/zephyr.json";
import logger from "../config/logger";
import { Public } from "@prisma/client/runtime/client";
import { boolean, number } from "zod";
import { cachedDataVersionTag } from "v8";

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

const POLL_INTERVAL_MS = 15_000; // 15 seconds

// -------------------------------
// ProfitTakenMonitorService
// -------------------------------

class ProfitTakeMonitorService {
  private connection: Connection;
  private program: Program<Zephyr>;
  private executorKeypair: Keypair;
  private isRunning: boolean;
  private poolTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    const rpcUrl = process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
    this.connection = new Connection(rpcUrl, "confirmed");

    // Load the executor keypair from env (base58 private key)
    // In production this should be a dedicated low-SOL keypair used only
    // to pay transaction fees for automated instructions
    const rawKey = process.env.EXECUTOR_PRIVATE_KEY;
    if (!rawKey) {
      throw new Error(
        "EXECUTOR_PRIVATE_KEY is not set. " +
          "Add a base58 private key to .env for the profit-take executor.",
      );
    }

    this.executorKeypair = Keypair.fromSecretKey(bs58.default.decode(rawKey));

    // Build Anchor program (read-write, use executor as fee payer)
    const wallet = new Wallet(this.executorKeypair);
    const provider = new AnchorProvider(this.connection, wallet, {
      commitment: "confirmed",
    });
    this.program = new Program<Zephyr>(IDL as any, provider);

    log.info("ProfitTakeMonitorService initialized", {
      executor: this.executorKeypair.publicKey.toBase58(),
    });
  }

  // ---------- Lifecycle -------------------

  public start(): void {
    if (this.isRunning) {
      log.warn("ProfitTakeMonitorService already running");
      return;
    }
    this.isRunning = true;
    log.info(`🔍 ProfitTakeMonitorService starting (poll every ${POLL_INTERVAL_MS / 1000}s)`);

    // Run immediately then on interval
    this.poll().catch((err) => log.error("Initial pool error", { err }));
    this.poolTimer = setInterval(() => {
      this.poll().catch((err) => log.error("Pool error", { err }));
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

  /**
   * Fetch all active master vaults from the database, check their position
   * against the latest oracle price, and trigger profit-taking if warranted.
   */
  private async poll(): Promise<void> {
    if (!this.isRunning) return;

    // Only monitor vaults that are not paused and have an open position.
    // we use take_profit_trigger_bps > 0 as a proxy for "has profit-taking configured".
    const vaults = await prisma.masterExecutionVault.findMany({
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

    if (vaults.length == 0) return;

    log.debug(`Polling ${vaults.length} vault(s) for profit-take opportunities`);

    for (const vault of vaults) {
      try {
        await this.checkVault(vault);
      } catch (err: any) {
        // Log and continue — don't let one vault failure stop the loop
        log.error("Error checking vault", { vaultPda: vault.vaultPda, err: err.message });
      }
    }
  }

  // ── Per-vault logic ──────────────────────────

  private async checkVault(vault: {
    vaultPda: string;
    masterWallet: string;
    takeProfitTriggerBps: number;
    takeProfitSellBps: number;
  }): Promise<void> {
    // 1. Fetch on-chain account to get current position state
    const onChain = await this.fetchOnChainVault(vault.vaultPda);
    if (!onChain) return;

    const pos = onChain.currentPostion;

    // Skip if no open postion, or profit already taken this cycle
    const isClosed = pos.state && "closed" in pos.state;
    if (isClosed || pos.profitTaken) return;

    const entryPrice: bigint = BigInt(pos.entryPrice.toString());
    const positionSize: bigint = BigInt(pos.size.toString());

    if (entryPrice === 0n || positionSize === 0n) return;

    // 2. Determine which token to price (from position data)
    // For now we use a hardcoded SOL feed. In M4, this will be stores on the position.
    const feedId =
      FEED_ID_MAP[onChain.tokenMint?.toString() ?? ""] ??
      FEED_ID_MAP["So11111111111111111111111111111111111111112"];

    let oraclePrice: OraclePrice;
    try {
      oraclePrice = await fetchPythPrice(feedId);
    } catch (error: any) {
      log.warn("Oracle fetch failed, skipping vault", {
        vaultPda: vault.vaultPda,
        err: error.message,
      });
      return;
    }

    const currentPrice = oraclePrice.microUsd;

    //3. Calculate profit on bps
    if (currentPrice <= entryPrice) return; // not in profit

    const profitBps = ((currentPrice - entryPrice) * 10_000n) / entryPrice;
    const triggerBps = BigInt(vault.takeProfitTriggerBps);

    log.debug("Position check", {
      vaultPda: vault.vaultPda,
      entryPrice: entryPrice.toString(),
      currentPrice: currentPrice.toString(),
      profitBps: profitBps.toString(),
      triggerBps: triggerBps.toString(),
      priceDisplay: microUsdToDisplay(currentPrice),
    });

    if (profitBps < triggerBps) return; // threshold not met yet

    log.info("🎯 Profit-take threshold crossed!", {
      vaultPda: vault.vaultPda,
      profitBps: profitBps.toString(),
      triggerBps: triggerBps.toString(),
      currentPrice: microUsdToDisplay(currentPrice),
    });

    // 4. Submit trigger_profit_take on-chain
    await this.submitTrigger(vault.vaultPda, vault.masterWallet, currentPrice);
  }

  // ── On-chain interactions ────────────────────

  /**
   * Fetch the on-chain MasterExecutionVault account via Anchor.
   */
  private async fetchOnChainVault(vaultPda: string): Promise<any | null> {
    try {
      const pubkey = new PublicKey(vaultPda);
      return await this.program.account.masterExecutionVault.fetch(pubkey);
    } catch (error: any) {
      log.warn("Could not fetch on-chain vault", { vaultPda, err: error.message });
      return null;
    }
  }

  /**
   * Submit the trigger_profit_take instruction
   * If it succeeds, immediately execute the Jupiter swap.
   */
  private async submitTrigger(
    vaultPda: string,
    masterWallet: string,
    oraclePriceMicroUsd: bigint,
  ): Promise<void> {
    try {
      const masterVaultPubkey = new PublicKey(vaultPda);
      const masterWalletPubkey = new PublicKey(masterWallet);

      // Derive master vault PDA to verify
      const [derivePda] = PublicKey.findProgramAddressSync(
        [Buffer.from("master_vault"), masterWalletPubkey.toBuffer()],
        this.program.programId,
      );

      if (derivePda.toBase58() !== vaultPda) {
        log.error("PDA mismatch — skipping trigger", { vaultPda });
        return;
      }

      const oraclePriceArg = new BN(oraclePriceMicroUsd.toString());

      const signature = await this.program.methods
        .triggerProfitTake(oraclePriceArg)
        .accountsStrict({
          executor: this.executorKeypair.publicKey,
          masterVault: masterVaultPubkey,
          systemProgram: "11111111111111111111111111111111",
        })
        .signers([this.executorKeypair])
        .rpc({ commitment: "confirmed" });

      log.info("✅ trigger_profit_take submitted", { signature, vaultPda });
      // 5. Execute Jupiter swap for the sell quantity
      // The on-chain instruction already updated the position state.
      // We now execute the actual swap off-chain.
      await this.executePostTriggerSwap(vaultPda, masterWallet, signature);
    } catch (error: any) {
      // If the on-chain call fails (e.g. threshold not met due to race),
      // log and continue — the next poll will re-evaluate.
      log.error("trigger_profit_take failed", { vaultPda, err: error.message });
    }
  }

  /**
   * After trigger_profit_take succeeds on-chain, execute the Jupiter swap
   * for the sell_quantity. the sell_quantity is recalculated here from the
   * on-chain state to avoid stale data
   */
  private async executePostTriggerSwap(
    vaultPda: string,
    masterWallet: string,
    triggerSignature: string,
  ): Promise<void> {
    try {
      // Re-fetch on-chain state to get the actual sell quantity
      const onChain = await this.fetchOnChainVault(vaultPda);
      if (!onChain) return;

      const pos = onChain.currentPostion;

      // the on-chain position instruction already reduced position size.
      // original_size - remaining_size = sell_quantity.
      // We store the sell quantity in the DB trade record after the swap.

      // For SOL → USDC (most common profit-take): sell SOL, receive USDC
      const SOL_MINT = "So11111111111111111111111111111111111111112";
      const USDC_MINT_DEVNET = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

      // Recalculate sell_quantity from original tx logs
      // (simplified: use stored vault takeProfitSellBps against current size)
      const vaultDb = await prisma.masterExecutionVault.findUnique({
        where: { vaultPda },
        select: { takeProfitSellBps: true },
      });
      if (!vaultDb) return;

      // current size after trigger = onChain pos.size (position was already reduced on-chain)
      // original size = current + what was sold
      // We can only sell what was already removed from on-chain, so we use
      // the delta. For simplicity, use the remaining size as a proxy.
      const remainingSize: bigint = BigInt(pos.size.toString());

      // Approximate: if take_profit_sell_bps = 5000 (50%), then
      // sell_quantity ≈ remainingSize (the half that was removed on-chain was equal to remainingSize)
      // A proper implementation would read this from the emitted event.
      // For now, derive from sell bps.
      const sellBps = BigInt(vaultDb.takeProfitSellBps);
      const sellQuantity = (remainingSize * sellBps) / (10_000n - sellBps);

      if (sellQuantity === 0n) {
        log.warn("Sell quantity is 0, skipping Jupiter swap", { vaultPda });
        return;
      }

      log.info("Executing Jupiter profit-take swap", {
        vaultPda,
        sellQuantity: sellQuantity.toString(),
        inputMint: SOL_MINT,
        outputMint: USDC_MINT_DEVNET,
      });

      const fillSummary = await jupiterService.executeWithRetry(
        SOL_MINT,
        USDC_MINT_DEVNET,
        sellQuantity,
        this.executorKeypair,
      );

      log.info("✅ Profit-take swap complete", {
        vaultPda,
        totalInput: fillSummary.totalInputConsumed.toString(),
        totalOutput: fillSummary.totalOutputReceived.toString(),
        attempts: fillSummary.attempts,
      });

      // Record the trade in the database
      await this.recordProfitTakeTrade(
        vaultPda,
        masterWallet,
        SOL_MINT,
        USDC_MINT_DEVNET,
        fillSummary.totalInputConsumed,
        fillSummary.totalOutputReceived,
        fillSummary.signatures,
        triggerSignature,
      );
    } catch (error) {
      log.error("Post-trigger swap failed", { vaultPda, err: error.message });
      // The on-chain position state is already updated (profit_taken=true).
      // The next manual override endpoint can be used to retry the swap.
    }
  }

  /**
   * Record the profit-take trade in the database
   */
  private async recordProfitTakeTrade(
    vaultPda: string,
    masterWallet: string,
    tokenIn: string,
    tokenOut: string,
    amountInRaw: bigint,
    amountOutRaw: bigint,
    signatures: string[],
    triggerSignature: string,
  ): Promise<void> {
    try {
      const masterVault = await prisma.masterExecutionVault.findUnique({
        where: { vaultPda },
        select: { id: true },
      });
      if (!masterWallet) return;

      // Record using primary signature, append others in errorMessage for audit
      const primarySig = signatures[0] ?? triggerSignature;
      const extraSigs = signatures.slice(1);

      await prisma.trade.create({
        data: {
          signature: primarySig,
          vaultPda,
          vaultType: "MASTER",
          masterExecutionVaultId: masterVault.id,
          tokenIn,
          tokenOut,
          amountInRaw,
          amountOutRaw,
          amountInDecimal: Number(amountInRaw) / 1e9,
          amountOutDecimal: Number(amountOutRaw) / 1e6, // USDC has 6 decimals
          slippage: 0.5,
          status: "CONFIRMED",
          errorMessage:
            extraSigs.length > 0 ? `Partial fill retry sigs: ${extraSigs.join(", ")}` : null,
        },
      });

      log.info("Profit-take trade recorded in DB", { signature: primarySig });
    } catch (error) {
      log.error("Failed to record profit-take trade", { err: error.message });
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
