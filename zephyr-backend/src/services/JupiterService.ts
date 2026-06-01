// backend/src/services/JupiterService.ts

// Jupiter V6 Quote API + swap execution via off-chain sign-and-send.
// This is the standard production pattern for Solana DeFi aggregators —
// full on-chain CPI to Jupiter is an M4 concern.
import {
  Connection,
  Keypair,
  VersionedTransaction,
  PublicKey,
  TransactionConfirmationStrategy,
} from "@solana/web3.js";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "JupiterService" });

const JUPITER_QUOTE_API_URL = process.env.JUPITER_QUOTE_API_URL || "https://api.jup.ag/swap/v1";

const DEFAULT_SLIPPAGE_BPS = 50; // 0.5% slippage
const MAX_RETRIES = 3; // Max retries for transaction confirmation
const RETRY_DELAY_MS = 2_000; // Delay between retries

interface JupiterQuoteResponse {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: unknown[];
}

export interface SwapQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  slippageBps: number;
  priceImpactPct: string;
  routePlan: unknown[];
  /** Full raw quote object returned by Jupiter - passed directly to /swap */
  _raw: unknown;
}

export interface SwapResult {
  signature: string;
  /** Actual input amount consumed (from transaction meta) */
  inputAmount: bigint;
  /** Actual output amount received (from transaction meta) */
  outputAmount: bigint;
  /** True if the full requested amount of the swap was filled*/
  fullyFilled: boolean;
}

export interface PartialFillSummary {
  totalInputConsumed: bigint;
  totalOutputReceived: bigint;
  attempts: number;
  signatures: string[];
}

class JupiterService {
  private connection: Connection;

  constructor() {
    const rpcUrl = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
    this.connection = new Connection(rpcUrl, "confirmed");
    log.info(`JupiterService initialized with RPC: ${rpcUrl}`);
  }

  // -- Private helpers --

  /**
   * Sleep for a given number of milliseconds.
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // -- Public API --

  /**
   * Fetch the best route for a token swap from Jupiter V6.
   *
   * @param inputMint   Token to sell (mint address as base58)
   * @param outputMint  Token to buy (mint address as base58)
   * @param amount      Amount to sell in token base units (e.g. lamports for SOL)
   * @param slippageBps Slippage tolerance in basis points (default 50 = 0.5%)
   */
  public async getQuote(
    inputMint: string,
    outputMint: string,
    amount: bigint,
    slippageBps: number = DEFAULT_SLIPPAGE_BPS,
    onlyDirectRoutes: boolean = false,
  ): Promise<SwapQuote> {
    const params =
      `?inputMint=${inputMint}` +
      `&outputMint=${outputMint}` +
      `&amount=${amount.toString()}` +
      `&slippageBps=${slippageBps}` +
      `&onlyDirectRoutes=${onlyDirectRoutes}` +
      `&asLegacyTransaction=false`;

    const fetchQuote = async (baseUrl: string) => {
      const url = `${baseUrl}/quote${params}`;
      log.debug("Fetching jupiter quote", { url });

      try {
        const response = await fetch(url, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(10_000),
        });

        if (!response.ok) {
          const body = await response.text();
          throw new Error(`Jupiter quote API error: ${response.status}: ${body}`);
        }

        const jsonData = (await response.json()) as JupiterQuoteResponse;
        log.debug("Jupiter quote received", {
          inputMint: jsonData.inputMint,
          outputMint: jsonData.outputMint,
          outAmount: jsonData.outAmount,
        });
        return jsonData;
      } catch (err: any) {
        log.error("Jupiter quote fetch failed", {
          url,
          error: err.message,
          stack: err.stack,
        });
        throw err;
      }
    };

    const raw = await fetchQuote(JUPITER_QUOTE_API_URL);
    return this.mapQuoteResponse(raw);
  }

  /**
   * Helper to map Jupiter response to our internal type
   */
  private mapQuoteResponse(raw: JupiterQuoteResponse): SwapQuote {
    return {
      inputMint: raw.inputMint,
      outputMint: raw.outputMint,
      outAmount: raw.outAmount,
      inAmount: raw.inAmount,
      otherAmountThreshold: raw.otherAmountThreshold,
      slippageBps: raw.slippageBps,
      priceImpactPct: raw.priceImpactPct,
      routePlan: raw.routePlan,
      _raw: raw,
    };
  }

  /**
   * Fetch serialized swap instructions from Jupiter V6.
   */
  public async getSwapInstructions(
    quoteResponse: any,
    userPublicKey: string,
    wrapAndUnwrapSol: boolean = true,
  ): Promise<any> {
    const body = JSON.stringify({
      quoteResponse,
      userPublicKey,
      wrapAndUnwrapSol,
      dynamicComputeUnitLimit: true,
    });

    const fetchInstructions = async (baseUrl: string) => {
      const url = `${baseUrl}/swap-instructions`;
      log.debug("Fetching jupiter swap instructions", { url });

      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body,
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        const bodyText = await response.text();
        throw new Error(`Jupiter swap-instructions API error: ${response.status}: ${bodyText}`);
      }

      return await response.json();
    };

    return await fetchInstructions(JUPITER_QUOTE_API_URL);
  }

  /**
   * Execute a swap for a given quote
   * Signs the serialized VersionTransaction with the executor kepair
   * and broadcast it. Returns actual filled aamount parsed from the tx meta
   *
   * @params quote Quoote genrated by getQuote() or directly from Jupiter API
   * @params executor Keypair that will sign the transaction (backend executor)
   */
  public async executeswap(quote: SwapQuote, executor: Keypair): Promise<SwapResult> {
    log.info("Executing Jupiter swap", {
      inputMint: quote.inputMint,
      outputMint: quote.outputMint,
      inAmount: quote.inAmount,
    });

    // Step 1: Get the swap transaction from Jupiter API /swap endpoint
    const swapResponse = await fetch(`${JUPITER_QUOTE_API_URL}/swap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        quoteResponse: quote._raw,
        userPublicKey: executor.publicKey.toBase58(),
        dynamicComputeUnitLimit: true,
        prioritizationFeeLamports: "auto",
      }),
      signal: AbortSignal.timeout(15_000), // 15 second timeout
    });

    if (!swapResponse.ok) {
      const body = await swapResponse.text();
      throw new Error(`Jupiter swap API error: ${swapResponse.status}: ${body}`);
    }

    const { swapTransaction } = (await swapResponse.json()) as { swapTransaction: string };

    // Step 2: Deserialize the transaction, sign and send it
    const txBuffer = Buffer.from(swapTransaction, "base64");
    const tx = VersionedTransaction.deserialize(txBuffer);
    tx.sign([executor]);

    const rawTx = tx.serialize();

    let signature: string | null = null;
    for (let attempts = 1; attempts < MAX_RETRIES; attempts++) {
      try {
        signature = await this.connection.sendRawTransaction(rawTx, {
          skipPreflight: false,
          maxRetries: 2,
        });
        break;
      } catch (error: any) {
        log.warn(`Send attempt ${attempts} failed`, { err: error.message });
        if (attempts === MAX_RETRIES) {
          await this.sleep(RETRY_DELAY_MS * attempts); // Exponential backoff
        }
      }

      if (!signature) throw new Error("Failed to send transaction after multiple attempts");

      // Ste[3: confirm the transaction
      const { blockhash, lastValidBlockHeight } =
        await this.connection.getLatestBlockhash("confirmed");
      const strategy: TransactionConfirmationStrategy = {
        signature,
        blockhash,
        lastValidBlockHeight,
      };

      const confirmation = await this.connection.confirmTransaction(strategy, "confirmed");
      if (confirmation.value.err) {
        throw new Error(`Transaction failed on-chain: ${JSON.stringify(confirmation.value.err)}`);
      }

      // Step 4: Parse actual fill amounts from tx meta (token balance deltas)
      const { inputAmount, outputAmount } = await this.parseFilledAmounts(
        signature,
        quote.inputMint,
        quote.outputMint,
        executor.publicKey,
      );

      const fullyFilled = inputAmount.toString() === BigInt(quote.inAmount).toString();

      log.info("Swap confirmed", {
        signature,
        inputAmount: inputAmount.toString(),
        outputAmount: outputAmount.toString(),
        fullyFilled,
      });

      return { signature, inputAmount, outputAmount, fullyFilled };
    }
  }

  /**
   * Execute a swap with automatic partial-fill retry.
   * If the first attempt only partially fills, retries with the remaining
   * unfilled amount up to MAX_RETRIES times.
   *
   * Backoff: 5s, 10s, 20s between retries
   */
  public async executeWithRetry(
    inputMint: string,
    outputMint: string,
    totalAmount: bigint,
    executor: Keypair,
    slippageBps: number = DEFAULT_SLIPPAGE_BPS,
  ): Promise<PartialFillSummary> {
    let remainingAmount = totalAmount;
    let totalInputConsumed = 0n;
    let totalOutputReceived = 0n;
    const signatures: string[] = [];
    const backoffMs = [5_000, 10_000, 20_000];

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      if (remainingAmount === 0n) break;

      try {
        log.info(`Swap attempt ${attempt}/${MAX_RETRIES}`, {
          remainingAmount: remainingAmount.toString(),
        });

        const quote = await this.getQuote(inputMint, outputMint, remainingAmount, slippageBps);
        const result = await this.executeswap(quote, executor);

        totalInputConsumed += result.inputAmount;
        totalOutputReceived += result.outputAmount;
        signatures.push(result.signature);
        remainingAmount -= result.inputAmount;

        if (result.fullyFilled || remainingAmount === 0n) break;
        log.warn("Partial fill detected", {
          filled: result.inputAmount.toString(),
          remainingAmount: remainingAmount.toString(),
        });

        if (attempt < MAX_RETRIES) {
          await this.sleep(backoffMs[attempt - 1] ?? 20_000); // Backoff before next attempt
        }
      } catch (error: any) {
        log.error(`Swap attempt ${attempt} error`, { err: error.message });
        if (attempt === MAX_RETRIES) throw error;
        await this.sleep(backoffMs[attempt - 1] ?? 20_000);
      }
    }

    return {
      totalInputConsumed,
      totalOutputReceived,
      attempts: signatures.length,
      signatures,
    };
  }

  // -- Private helpers -------
  /**
   * Parse the actual filled amounts from a confirmed transaction's
   * pre/post token balance deltas
   */
  private async parseFilledAmounts(
    signature: string,
    inputMint: string,
    outputMint: string,
    userPubKey: PublicKey,
  ): Promise<{ inputAmount: bigint; outputAmount: bigint }> {
    const tx = await this.connection.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });

    if (!tx?.meta) {
      log.warn("Could not fetch tx meta for fill parsing, using estimate", { signature });
      return { inputAmount: 0n, outputAmount: 0n };
    }

    const { preTokenBalances, postTokenBalances } = tx.meta;
    if (!preTokenBalances || !postTokenBalances) {
      log.warn("No token balance info in tx meta, using estimate", { signature });
      return { inputAmount: 0n, outputAmount: 0n };
    }

    const userBase58 = userPubKey.toBase58();

    const getDelta = (mint: string): bigint => {
      const pre = preTokenBalances.find((b) => b.mint === mint && b.owner === userBase58);
      const post = postTokenBalances.find((b) => b.mint === mint && b.owner === userBase58);
      const preAmount = BigInt(pre?.uiTokenAmount.amount ?? "0");
      const postAmount = BigInt(post?.uiTokenAmount.amount ?? "0");
      return postAmount - preAmount; // positive = received, negative = sent
    };

    const inputDelta = getDelta(inputMint); // should be negative (sent)
    const outputDelta = getDelta(outputMint); // should be positive (received)

    return {
      inputAmount: inputDelta < 0n ? -inputDelta : inputDelta,
      outputAmount: outputDelta > 0n ? outputDelta : -outputDelta,
    };
  }
}

export const jupiterService = new JupiterService();
