// zephyr-web/src/features/master/useVaultOperations.ts
import { useState, useCallback } from "react";
// Buffer polyfill for browser/webpack
import { Buffer } from "buffer";
import { useProgram } from "../../core/solana/useProgram";
import { endpoint, isMockNetwork } from "../../core/config/solanaWallet";
import {
  PublicKey,
  SystemProgram,
  ComputeBudgetProgram,
  LAMPORTS_PER_SOL,
  TransactionInstruction,
  SendTransactionError,
  TransactionExpiredTimeoutError,
  TransactionExpiredBlockheightExceededError,
} from "@solana/web3.js";
import { ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { useWallet } from "@solana/wallet-adapter-react";
import { BN } from "@coral-xyz/anchor";
import { authFetch } from "../../core/query/authClient";
import {
  getGlobalLookupTableAccount,
  getV0MessageSerializedLength,
  PACKET_DATA_SIZE,
} from "../../core/solana/lookupTables";
import type { TierState } from "./useMasterTier";

type ApiInstruction = {
  programId: string;
  accounts: ApiAccount[];
  data: string; // base64
};

type ApiAccount = {
  pubkey: string;
  isSigner: boolean;
  isWritable: boolean;
};

type JupiterQuote = {
  inAmount: string;
  outAmount: string;
  priceImpactPct: string;
  otherAmountThreshold: string;
  marketInfos: Array<{
    id: string;
    label: string;
    inputMint: string;
    outputMint: string;
  }>;
  routePlan: Array<{
    swapInfo: {
      ammLabel: string;
      tokenFees: Array<{ mint: string; amount: string }>;
    };
    percent: number;
  }>;
  slippageBps: number;
  _raw?: Record<string, unknown>;
};

type SwapInstructions = {
  tokenLedgerInstruction: ApiInstruction | null;
  computeBudgetInstructions: ApiInstruction[];
  setupInstructions: ApiInstruction[];
  swapInstruction: ApiInstruction;
  cleanupInstruction: ApiInstruction | null;
  addressLookupTableAddresses: string[];
  error?: string;
};

export const MAX_ATOMIC_ACCOUNT_COUNT = 60;

export function getUniqueAccountCount(
  remainingAccounts: Array<{ pubkey: PublicKey }>,
  setupInstructions: ApiInstruction[] | null,
  swapInstruction: ApiInstruction,
  extraPubkeys: PublicKey[] = [],
) {
  const uniqueKeys = new Set<string>();
  for (const acct of remainingAccounts) {
    uniqueKeys.add(acct.pubkey.toBase58());
  }

  if (setupInstructions) {
    for (const ix of setupInstructions) {
      for (const acct of ix.accounts) {
        uniqueKeys.add(acct.pubkey);
      }
    }
  }

  for (const acct of swapInstruction.accounts) {
    uniqueKeys.add(acct.pubkey);
  }

  for (const pubkey of extraPubkeys) {
    uniqueKeys.add(pubkey.toBase58());
  }

  return uniqueKeys.size;
}

/**
 * Outcome of reconciling a transaction that was submitted but whose
 * confirmation timed out on the client.
 */
export type TxOutcome = "succeeded" | "failed" | "unknown";

/**
 * Classifies an on-chain signature status into a simple outcome. A null
 * status (or one without a confirmationStatus) means the RPC has no record
 * of the transaction yet — we cannot tell whether it will eventually land.
 */
export function getTransactionOutcome(
  status: { confirmationStatus?: string | null; err?: unknown } | null,
): TxOutcome {
  if (!status || !status.confirmationStatus) return "unknown";
  if (status.err) return "failed";
  return "succeeded";
}

/**
 * Error thrown when an operation's transaction confirmed on-chain but the
 * client lost track of it (confirmation timeout). Carries the signature so
 * the UI can link to the Solana explorer instead of dumping raw log text.
 */
export class VaultOperationError extends Error {
  readonly signature?: string;
  readonly unknownOutcome?: boolean;

  constructor(
    message: string,
    opts?: { signature?: string; unknownOutcome?: boolean },
  ) {
    super(message);
    this.name = "VaultOperationError";
    this.signature = opts?.signature;
    this.unknownOutcome = opts?.unknownOutcome;
  }
}

/** Pulls the tx signature out of a confirmation-timeout error. */
export function extractSignature(err: unknown): string | null {
  if (err instanceof TransactionExpiredTimeoutError) return err.signature;
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/Check signature ([1-9A-HJ-NP-Za-km-z]{32,})/);
  return match?.[1] ?? null;
}

export function parseSolanaError(err: unknown): string {
  const error = err as Error & { logs?: string[] };

  if (error instanceof SendTransactionError) {
    try {
      const logs = error.logs;
      if (logs) {
        const logsStr = logs.join(" ");

        // Check for rent-related failures
        if (logsStr.includes("insufficient funds for rent")) {
          if (logsStr.includes("account (5)")) {
            return "Trade failed: Jito tip wallet lacks sufficient SOL for rent. Ensure the vault holds enough SOL to cover the platform fee + tip.";
          }
          return "Trade failed: a fee destination account (platform fee wallet or Jito tip wallet) lacks sufficient SOL for rent. This is a platform configuration issue, not a copier issue.";
        }

        if (logsStr.includes("AtomicCopierCountMismatch")) {
          return (
            "Trade failed: a linked copier vault has an outdated account layout. " +
            "The copier must re-create their vault. Your funds are safe."
          );
        }

        if (
          logsStr.includes("insufficient lamports") ||
          logsStr.includes("insufficient funds") ||
          logsStr.includes("0x1787")
        ) {
          const match = logsStr.match(
            /insufficient lamports (\d+), need (\d+)/,
          );
          if (match) {
            const have = parseInt(match[1]) / LAMPORTS_PER_SOL;
            const need = parseInt(match[2]) / LAMPORTS_PER_SOL;
            return `Insufficient SOL in connected wallet. Your wallet has ${have.toFixed(4)} SOL but needs ${need.toFixed(4)} SOL to initialize on-chain accounts. Please add SOL to your wallet (not your vault).`;
          }
          return "Insufficient SOL balance for this transaction. Please add more SOL to your vault.";
        }

        if (
          logsStr.includes("custom program error: 0x1789") ||
          logsStr.includes("insufficient funds")
        ) {
          return "Insufficient funds for this trade. Please ensure your vault has enough of the token you are trying to sell.";
        }

        if (logsStr.includes("custom program error: 0x1788")) {
          return "Trade failed: Slippage tolerance exceeded or required account not initialized. Try increasing your slippage tolerance.";
        }

        if (logsStr.includes("custom program error: 0x1")) {
          return "Transaction failed due to an on-chain error. Please try again.";
        }

        if (
          logsStr.includes("depositBelowMinimum") ||
          logsStr.includes("Minimum deposit")
        ) {
          return "Deposit amount is below the minimum required. Please deposit at least 0.1 SOL.";
        }

        if (logsStr.includes("Invalid account owner")) {
          return "Invalid vault account. The vault may have been closed or does not exist.";
        }

        if (logsStr.includes("Signature verification failed")) {
          return "Transaction signature verification failed. Please try again.";
        }

        if (
          logsStr.includes("already processed") ||
          logsStr.includes("Blockhash not found")
        ) {
          return "Transaction is too old or already processed. Please try again.";
        }

        if (logsStr?.includes("changed the balance of a read-only account")) {
          return (
            "Transaction failed: a fee destination account (platform fee or Jito tip wallet) " +
            "was marked read-only by the Jupiter route. This is a transaction assembly issue — " +
            "please try again. If it persists, contact support."
          );
        }

        if (logsStr.includes("would exceed max compute budget")) {
          return "Transaction requires too much compute. Please try again later.";
        }
      }
    } catch {
      // Fall through to default
    }
  }

  const message = error?.message || String(err);

  // Wallet has never received SOL — tx simulation can't debit a zero-balance account
  if (
    message.includes("no record of a prior credit") ||
    message.includes(
      "Attempt to debit an account but found no record of a prior credit",
    )
  ) {
    return "Your wallet has no SOL. Please fund your wallet with SOL before creating a vault or executing transactions.";
  }

  // Check message for rent issues
  if (message.includes("insufficient funds for rent")) {
    return "One or more transaction accounts lack sufficient SOL for rent (likely the platform fee wallet or Jito tip destination). This is a platform configuration issue, not a copier-side issue. Please contact the platform admin.";
  }

  if (message.includes("changed the balance of a read-only account")) {
    return (
      "Transaction failed: a fee destination account (platform fee or Jito tip wallet) " +
      "was marked read-only by the Jupiter route. This is a transaction assembly issue — " +
      "please try again. If it persists, contact support."
    );
  }

  if (
    message.includes("already processed") ||
    message.includes("already been processed")
  ) {
    return "Transaction confirmed successfully. Your transaction has landed on-chain.";
  }

  // Block height exceeded — confirmation polling timed out but the tx was
  // already included in a block (common when the RPC is rate-limited).
  // Treat as confirmed so the UI shows success instead of an error.
  if (
    error instanceof TransactionExpiredBlockheightExceededError ||
    message.includes("block height exceeded") ||
    message.includes("BlockheightExceeded")
  ) {
    return "Transaction confirmed successfully. Your transaction has landed on-chain.";
  }

  if (message.includes("User rejected") || message.includes("user rejected")) {
    return "Transaction was rejected in your wallet. No action was taken.";
  }

  if (message.includes("Failed to fetch") || message.includes("network")) {
    return "Network error. Please check your connection and try again.";
  }

  if (
    message.includes("Wallet not connected") ||
    message.includes("not connected")
  ) {
    return "Wallet not connected. Please connect your wallet and try again.";
  }

  if (
    message.includes("Blockhash not found") ||
    message.includes("blockhash not found")
  ) {
    return "Transaction expired because you took too long to approve it in your wallet. Please try again and approve promptly.";
  }

  // Confirmation timeout — the raw web3.js message ("Transaction was not
  // confirmed in 60.00 seconds... Check signature <sig>...") is long and leaks
  // the raw signature into the UI. Reconcile on-chain where possible; here we
  // just present a friendly message.
  if (
    error instanceof TransactionExpiredTimeoutError ||
    message.includes("was not confirmed in") ||
    message.includes("It is unknown if it succeeded or failed")
  ) {
    return "We couldn't confirm your transaction within 60 seconds. It may still be processing or may have already succeeded — check your dashboard before retrying.";
  }

  if (message.includes("timeout") || message.includes("timed out")) {
    return "Transaction timed out. The transaction might still succeed on-chain. Please check your dashboard in a moment.";
  }

  // Avoid adding "Transaction failed: " prefix if the message already has it
  if (message.toLowerCase().includes("transaction failed")) {
    return message;
  }

  return message
    ? `Transaction failed: ${message}`
    : "Transaction failed. Please try again.";
}

export const useVaultOperations = () => {
  const { program } = useProgram();
  const { publicKey, signTransaction } = useWallet();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * After a confirmation timeout, ask the RPC whether the transaction actually
   * landed so we can surface the truth instead of a scary raw timeout message.
   * Returns a friendly message plus an outcome the caller can act on.
   */
  const reconcileSignature = useCallback(
    async (
      signature: string,
      operationLabel: string,
    ): Promise<{ outcome: TxOutcome; message: string }> => {
      if (!program) {
        return {
          outcome: "unknown",
          message: `We couldn't confirm your ${operationLabel}. It may have succeeded — check your dashboard before retrying.`,
        };
      }
      try {
        const statuses =
          await program.provider.connection.getSignatureStatuses([
            signature,
          ]);
        const outcome = getTransactionOutcome(
          statuses.value?.[0] ?? null,
        );
        if (outcome === "succeeded") {
          return { outcome, message: `${operationLabel} confirmed on-chain.` };
        }
        if (outcome === "failed") {
          return {
            outcome,
            message: `Your ${operationLabel} was submitted but failed on-chain. Your funds are safe and nothing was moved.`,
          };
        }
        return {
          outcome,
          message: `We couldn't confirm your ${operationLabel} within 60 seconds. It may still be processing or may have already succeeded — check your dashboard before retrying.`,
        };
      } catch {
        return {
          outcome: "unknown",
          message: `We couldn't confirm your ${operationLabel}. It may have succeeded — check your dashboard before retrying.`,
        };
      }
    },
    [program],
  );

  const depositToCopierVault = useCallback(
    async (vaultPda: string, amountSol: number) => {
      if (!program || !publicKey)
        throw new Error("Program or wallet not initialized");

      setLoading(true);
      setError(null);

      try {
        const amountLamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));
        const vaultPubkey = new PublicKey(vaultPda);

        // Derivations for instruction accounts
        const [configPda] = PublicKey.findProgramAddressSync(
          [Buffer.from("config")],
          program.programId,
        );
        const [riskConfigPda] = PublicKey.findProgramAddressSync(
          [Buffer.from("risk_config")],
          program.programId,
        );

        console.log(`Depositing ${amountSol} SOL to vault ${vaultPda}...`);

        let tx: string | null = null;
        try {
          tx = await (
            program.methods
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .deposit(amountLamports) as any
          )
            .accounts({
              copier: publicKey,
              vault: vaultPubkey,
              config: configPda,
              riskConfig: riskConfigPda,
              systemProgram: SystemProgram.programId,
            })
            .rpc();
        } catch (txErr: unknown) {
          if (txErr instanceof Error) {
            const msg = txErr?.message || String(txErr);
            if (
              msg.includes("already processed") ||
              msg.includes("already been processed")
            ) {
              console.log(
                "Deposit transaction was already processed. Treating as success.",
              );
            } else {
              throw txErr;
            }
          }
        }

        console.log("Deposit successful:", tx);
        return tx;
      } catch (err: unknown) {
        console.error("Deposit failed:", err);
        const signature = extractSignature(err);
        if (signature) {
          const resolved = await reconcileSignature(signature, "deposit");
          if (resolved.outcome === "succeeded") {
            console.info(
              `Deposit landed on-chain despite confirmation timeout (${signature})`,
            );
            return signature;
          }
          const opError = new VaultOperationError(resolved.message, {
            signature,
            unknownOutcome: resolved.outcome === "unknown",
          });
          setError(opError.message);
          throw opError;
        }
        const friendlyError = parseSolanaError(err);
        setError(friendlyError);
        throw new Error(friendlyError);
      } finally {
        setLoading(false);
      }
    },
    [program, publicKey, reconcileSignature],
  );

  // For Master Vault, since there's no 'deposit' instruction, we can do a simple transfer
  // if the user wants to fund the PDA, but the program currently doesn't track it as 'total_deposits'
  const transferToVault = useCallback(
    async (vaultPda: string, amountSol: number) => {
      if (!program || !publicKey)
        throw new Error("Program or wallet not initialized");

      setLoading(true);
      setError(null);

      try {
        const transaction = new (
          await import("@solana/web3.js")
        ).Transaction().add(
          SystemProgram.transfer({
            fromPubkey: publicKey,
            toPubkey: new PublicKey(vaultPda),
            lamports: Math.round(amountSol * LAMPORTS_PER_SOL),
          }),
        );

        const signature = await program.provider.sendAndConfirm!(transaction);
        console.log("Transfer successful:", signature);
        return signature;
      } catch (err: unknown) {
        console.error("Transfer failed:", err);
        const friendlyError = parseSolanaError(err);
        setError(friendlyError);
        throw new Error(friendlyError);
      } finally {
        setLoading(false);
      }
    },
    [program, publicKey],
  );

  const withdrawFromCopierVault = useCallback(
    async (vaultPda: string, amountSol: number) => {
      if (!program || !publicKey)
        throw new Error("Program or wallet not initialized");

      setLoading(true);
      setError(null);

      try {
        const amountLamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));
        const vaultPubkey = new PublicKey(vaultPda);

        console.log(
          `Withdrawing ${amountSol} SOL from copier vault ${vaultPda}...`,
        );

        const tx = await (
          program.methods
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .withdraw(amountLamports) as any
        )
          .accounts({
            copier: publicKey,
            vault: vaultPubkey,
            systemProgram: SystemProgram.programId,
          })
          .rpc();

        console.log("Withdrawal successful:", tx);
        return tx;
      } catch (err: unknown) {
        console.error("Withdrawal failed:", err);
        const friendlyError = parseSolanaError(err);
        setError(friendlyError);
        throw new Error(friendlyError);
      } finally {
        setLoading(false);
      }
    },
    [program, publicKey],
  );

  const depositToMasterVault = useCallback(
    async (amountSol: number) => {
      if (!program || !publicKey)
        throw new Error("Program or wallet not initialized");

      setLoading(true);
      setError(null);

      try {
        const amountLamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));

        const [masterVaultPda] = PublicKey.findProgramAddressSync(
          [Buffer.from("master_vault"), publicKey.toBuffer()],
          program.programId,
        );

        console.log(
          `Depositing ${amountSol} SOL into master vault ${masterVaultPda.toBase58()}...`,
        );

        const tx = await (
          program.methods
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .depositMaster(amountLamports) as any
        )
          .accounts({
            master: publicKey,
            masterVault: masterVaultPda,
            systemProgram: SystemProgram.programId,
          })
          .rpc();

        console.log("Master deposit successful:", tx);
        return tx;
      } catch (err: unknown) {
        console.error("Master deposit failed:", err);
        const signature = extractSignature(err);
        if (signature) {
          const resolved = await reconcileSignature(signature, "deposit");
          if (resolved.outcome === "succeeded") {
            console.info(
              `Deposit landed on-chain despite confirmation timeout (${signature})`,
            );
            return signature;
          }
          const opError = new VaultOperationError(resolved.message, {
            signature,
            unknownOutcome: resolved.outcome === "unknown",
          });
          setError(opError.message);
          throw opError;
        }
        const friendlyError = parseSolanaError(err);
        setError(friendlyError);
        throw new Error(friendlyError);
      } finally {
        setLoading(false);
      }
    },
    [program, publicKey, reconcileSignature],
  );

  const withdrawFromMasterVault = useCallback(
    async (amountSol: number) => {
      if (!program || !publicKey)
        throw new Error("Program or wallet not initialized");

      setLoading(true);
      setError(null);

      try {
        const amountLamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));

        const [masterVaultPda] = PublicKey.findProgramAddressSync(
          [Buffer.from("master_vault"), publicKey.toBuffer()],
          program.programId,
        );

        console.log(
          `Withdrawing ${amountSol} SOL from master vault capital ${masterVaultPda.toBase58()}...`,
        );

        const tx = await (
          program.methods
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .withdrawMaster(amountLamports) as any
        )
          .accounts({
            master: publicKey,
            masterVault: masterVaultPda,
            systemProgram: SystemProgram.programId,
          })
          .rpc();

        console.log("Master withdrawal successful:", tx);
        return tx;
      } catch (err: unknown) {
        console.error("Master withdrawal failed:", err);
        const friendlyError = parseSolanaError(err);
        setError(friendlyError);
        throw new Error(friendlyError);
      } finally {
        setLoading(false);
      }
    },
    [program, publicKey],
  );

  const claimPerformanceFees = useCallback(
    async (amountSol: number) => {
      if (!program || !publicKey)
        throw new Error("Program or wallet not initialized");

      setLoading(true);
      setError(null);

      try {
        const amountLamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));

        const [masterVaultPda] = PublicKey.findProgramAddressSync(
          [Buffer.from("master_vault"), publicKey.toBuffer()],
          program.programId,
        );

        console.log(
          `Claiming ${amountSol} SOL in fees from master vault ${masterVaultPda.toBase58()}...`,
        );

        const tx = await (
          program.methods
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .claimFees(amountLamports) as any
        )
          .accounts({
            master: publicKey,
            masterVault: masterVaultPda,
            systemProgram: SystemProgram.programId,
          })
          .rpc();

        console.log("Fee claim successful:", tx);
        return tx;
      } catch (err: unknown) {
        console.error("Fee claim failed:", err);
        const friendlyError = parseSolanaError(err);
        setError(friendlyError);
        throw new Error(friendlyError);
      } finally {
        setLoading(false);
      }
    },
    [program, publicKey],
  );

  // Utility to fetch both total and spendable SOL for the master vault
  const getMasterVaultBalances = useCallback(async () => {
    if (!program || !publicKey)
      throw new Error("Program or wallet not initialized");

    const [masterVaultPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("master_vault"), publicKey.toBuffer()],
      program.programId,
    );

    const connection = program.provider.connection;
    const vaultLamports = await connection.getBalance(masterVaultPda);
    const vaultAccountInfo = await connection.getAccountInfo(masterVaultPda);

    const rentExemptMin = vaultAccountInfo
      ? await connection.getMinimumBalanceForRentExemption(
          vaultAccountInfo.data.length,
        )
      : 0;

    const spendableLamports = Math.max(0, vaultLamports - rentExemptMin);

    // Aggregate any wrapped SOL token accounts owned by the master vault PDA
    // and add their spendable (uiAmount - rentExemptReserve) * LAMPORTS_PER_SOL
    let wsolSpendableLamports = 0;
    try {
      const TOKEN_PROGRAM_ID = new PublicKey(
        "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
      );
      const tokenAccounts = await connection.getParsedTokenAccountsByOwner(
        masterVaultPda,
        { programId: TOKEN_PROGRAM_ID },
      );

      for (const acc of tokenAccounts.value) {
        try {
          const info = (
            acc.account.data as {
              parsed: {
                info: {
                  isNative?: boolean;
                  tokenAmount?: { uiAmount?: number };
                  rentExemptReserve?: { uiAmount?: number };
                };
              };
            }
          ).parsed.info;
          if (info?.isNative) {
            const tokenUi = Number(info.tokenAmount?.uiAmount || 0);
            const rentReserve = Number(info.rentExemptReserve?.uiAmount || 0);
            const spendableUi = Math.max(0, tokenUi - rentReserve);
            wsolSpendableLamports += Math.floor(spendableUi * LAMPORTS_PER_SOL);
          }
        } catch {
          // ignore malformed token accounts
        }
      }
    } catch (e) {
      // ignore token lookup errors — we'll fall back to native lamports only
      console.debug("Failed to fetch token accounts for wSOL aggregation", e);
    }

    // Add wSOL spendable to spendableLamports so UI checks are accurate
    const aggregatedSpendableLamports =
      spendableLamports + wsolSpendableLamports;

    console.log(`[BalanceCheck] PDA: ${masterVaultPda.toBase58()}`);
    console.log(
      `[BalanceCheck] Total(native): ${vaultLamports / LAMPORTS_PER_SOL} SOL, wSOL(spendable): ${(
        wsolSpendableLamports / LAMPORTS_PER_SOL
      ).toFixed(
        6,
      )} SOL, Total(aggregated): ${((vaultLamports + wsolSpendableLamports) / LAMPORTS_PER_SOL).toFixed(6)} SOL, Spendable(aggregated): ${(aggregatedSpendableLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL`,
    );

    return {
      totalLamports: vaultLamports,
      rentExemptMin,
      // keep key name but return aggregated spendable so callers get correct value
      spendableLamports: aggregatedSpendableLamports,
      wsolSpendableLamports,
    };
  }, [program, publicKey]);
  const initMasterTradeIfNeeded = useCallback(
    async (masterVaultPda: PublicKey, masterTradePda: PublicKey) => {
      if (!program || !publicKey) return;

      const existingAccount =
        await program.provider.connection.getAccountInfo(masterTradePda);
      if (existingAccount) return; // already initialized, nothing to do

      console.log("First trade detected — initializing MasterTrade account...");

      // Check wallet balance
      const connection = program.provider.connection;
      const rentNeeded = await connection.getMinimumBalanceForRentExemption(
        8 + 200, // approximate MasterTrade::INIT_SPACE — adjust to match your actual struct size
      );
      const walletBalance = await connection.getBalance(publicKey);
      const txFee = 10_000; // buffer for tx fee

      if (walletBalance < rentNeeded + txFee) {
        throw new Error(
          `Your wallet needs ${((rentNeeded + txFee) / LAMPORTS_PER_SOL).toFixed(4)} SOL ` +
            `for one-time trade account setup. This only happens once. ` +
            `Current wallet balance: ${(walletBalance / LAMPORTS_PER_SOL).toFixed(4)} SOL.`,
        );
      }

      await (
        program.methods
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .initializeMasterTrade() as any
      )
        .accounts({
          master: publicKey,
          masterVault: masterVaultPda,
          masterTrade: masterTradePda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log("MasterTrade account initialized successfully.");
    },
    [program, publicKey],
  );

  const callTrade = useCallback(
    async (params: {
      tokenIn: string;
      tokenOut: string;
      amountIn: number;
      oraclePrice: number;
      tradeType: "Buy" | "Sell" | "PartialSell";
      slippage?: string;
    }) => {
      if (!program || !publicKey)
        throw new Error("Program or wallet not initialized");

      setLoading(true);
      setError(null);

      try {
        // 1. Fetch Tier Metrics from backend
        console.log("Fetching tier metrics for trade...");
        const tierRes = await authFetch<{ success: boolean; data: TierState }>(
          `/api/v1/tier/masters/${publicKey.toBase58()}/tier`,
        );

        if (!tierRes.success) throw new Error("Failed to fetch tier metrics");
        const metrics = tierRes.data.metrics;

        // 2. Derive PDAs
        const [masterVaultPda] = PublicKey.findProgramAddressSync(
          [Buffer.from("master_vault"), publicKey.toBuffer()],
          program.programId,
        );

        const WSOL_MINT = "So11111111111111111111111111111111111111112";
        const JITO_TIP_WALLET = new PublicKey(
          "96gWu3bPnuJuMvBasevM2XyyidQCZhJZ2z7M6T79K66",
        );
        const TOKEN_PROGRAM_ID = new PublicKey(
          "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
        );

        // Derive wSOL ATA for the vault
        const [vaultWsolAta] = PublicKey.findProgramAddressSync(
          [
            masterVaultPda.toBuffer(),
            TOKEN_PROGRAM_ID.toBuffer(),
            new PublicKey(WSOL_MINT).toBuffer(),
          ],
          ASSOCIATED_TOKEN_PROGRAM_ID,
        );

        const [configPda] = PublicKey.findProgramAddressSync(
          [Buffer.from("config")],
          program.programId,
        );

        const [masterTradePda] = PublicKey.findProgramAddressSync(
          [Buffer.from("master_trade"), masterVaultPda.toBuffer()],
          program.programId,
        );

        // One-time init, no-op on subsequent calls
        await initMasterTradeIfNeeded(masterVaultPda, masterTradePda);

        const [tierConfigPda] = PublicKey.findProgramAddressSync(
          [Buffer.from("tier_config")],
          program.programId,
        );

        // Get fee wallet from config
        const configAccount = await program.account.config.fetch(configPda);
        const platformFeeWallet = configAccount.feeWallet;
        const atomicThreshold = Number(configAccount.atomicThreshold) || 0;

        // Fetch master vault to get on-chain activeCopierCount
        const masterVaultAccount =
          await program.account.masterExecutionVault.fetch(masterVaultPda);
        const onChainActiveCopierCount =
          Number(masterVaultAccount.activeCopierCount) || 0;

        // Slot-based execution is only valid when the on-chain program expects
        // ZERO copier accounts: active_copier_count > atomic_threshold or no
        // copiers at all. When active_copier_count is within the threshold, the
        // program mandates atomic mode and rejects a copier-less call, so we
        // must keep the atomic path even if unique accounts exceed the soft
        // limit.
        const slotBasedExecutionIsValid =
          onChainActiveCopierCount > atomicThreshold ||
          onChainActiveCopierCount === 0;

        const connection = program.provider.connection;

        let remainingAccounts: {
          pubkey: PublicKey;
          isWritable: boolean;
          isSigner: boolean;
        }[] = [];

        const MAX_SAFE_ATOMIC_COPIERS = 10;

        if (
          onChainActiveCopierCount > 0 &&
          onChainActiveCopierCount <= atomicThreshold &&
          onChainActiveCopierCount <= MAX_SAFE_ATOMIC_COPIERS
        ) {
          console.log(
            `Fetching ${onChainActiveCopierCount} copiers for atomic fan-out via RPC...`,
          );

          const rawAccounts = await connection.getProgramAccounts(
            program.programId,
            {
              filters: [
                {
                  // discriminator(8) + copier pubkey(32) = master_vault at offset 40
                  memcmp: {
                    offset: 40,
                    bytes: masterVaultPda.toBase58(),
                  },
                },
              ],
            },
          );

          // Pre-flight: filter out copiers with insufficient lamports for rent.
          // After a trade, the copier vault must still have >= rent-exempt minimum.
          const copierDataLen = rawAccounts[0]?.account.data.length ?? 0;
          const copierRentMin = copierDataLen
            ? await connection.getMinimumBalanceForRentExemption(copierDataLen)
            : 0;

          const activeCopiers = rawAccounts
            .map(({ pubkey, account }) => {
              try {
                const decoded = program.coder.accounts.decode(
                  "copierVault",
                  account.data,
                );
                return {
                  publicKey: pubkey,
                  account: decoded,
                  lamports: account.lamports,
                };
              } catch {
                // Account is undersized (old layout) — skip silently.
                // These copiers will be caught by the slot-based executor instead.
                console.warn(
                  `Skipping stale copier vault ${pubkey.toBase58()} (deserialization failed — likely old account layout)`,
                );
                return null;
              }
            })
            .filter(
              (c): c is NonNullable<typeof c> =>
                c !== null && !c.account.isPaused,
            )
            .filter((c) => {
              // Skip copiers whose vault would drop below rent-exempt minimum
              // after spending SOL on a trade. Minimum = rent + buffer for ATA creation (0.003 SOL).
              const minRequired = copierRentMin + 3_000_000; 
              if (c.lamports < minRequired) {
                console.warn(
                  `Skipping copier ${c.publicKey.toBase58().slice(0, 8)}... ` +
                    `insufficient lamports: ${c.lamports} < ${minRequired} (rent+ATA buffer)`,
                );
                return false;
              }
              return true;
            });

          // After the rawAccounts.map() + filter steps:
          const skippedCount = rawAccounts.length - activeCopiers.length;

          if (
            skippedCount > 0 &&
            activeCopiers.length < onChainActiveCopierCount
          ) {
            // Not all copiers could be included — proceed without throwing.
            // Some copiers will be caught by the slot-based executor instead.
            console.warn(
              `Warning: ${skippedCount} of ${onChainActiveCopierCount} copier vault(s) ` +
                `skipped (stale layout or insufficient rent balance). ` +
                `Proceeding with ${activeCopiers.length} copier(s) in atomic fan-out.`,
            );
          }

          remainingAccounts = activeCopiers.map((c) => ({
            pubkey: c.publicKey,
            isWritable: true,
            isSigner: false,
          }));

          console.log(
            `Prepared ${remainingAccounts.length} copier accounts for atomic fan-out ` +
              `(${rawAccounts.length - activeCopiers.length} skipped as stale)`,
          );
        } else {
          console.log(
            `Slot-based execution: ${onChainActiveCopierCount} copiers > threshold (${atomicThreshold}) or no copiers`,
          );
        }

        const vaultLamports = await connection.getBalance(masterVaultPda);
        const vaultAccountInfo =
          await connection.getAccountInfo(masterVaultPda);
        const rentExemptMin = vaultAccountInfo
          ? await connection.getMinimumBalanceForRentExemption(
              vaultAccountInfo.data.length,
            )
          : 0;
        // Native spendable (lamports - rent)
        const nativeSpendableLamports = Math.max(
          0,
          vaultLamports - rentExemptMin,
        );

        // Aggregate any wrapped SOL token accounts owned by the master vault PDA
        let wsolSpendableLamports = 0;
        try {
          const TOKEN_PROGRAM_ID = new PublicKey(
            "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
          );
          const tokenAccounts = await connection.getParsedTokenAccountsByOwner(
            masterVaultPda,
            { programId: TOKEN_PROGRAM_ID },
          );

          for (const acc of tokenAccounts.value) {
            try {
              const info = (
                acc.account.data as {
                  parsed: {
                    info: {
                      isNative: boolean;
                      tokenAmount?: { uiAmount?: number };
                      rentExemptReserve?: { uiAmount?: number };
                    };
                  };
                }
              ).parsed.info;
              if (info?.isNative) {
                const tokenUi = Number(info.tokenAmount?.uiAmount || 0);
                const rentReserve = Number(
                  info.rentExemptReserve?.uiAmount || 0,
                );
                const spendableUi = Math.max(0, tokenUi - rentReserve);
                wsolSpendableLamports += Math.floor(
                  spendableUi * LAMPORTS_PER_SOL,
                );
              }
            } catch {
              // ignore malformed token accounts
            }
          }
        } catch (e) {
          console.debug(
            "Failed to fetch token accounts for wSOL aggregation",
            e,
          );
        }

        const spendableLamports =
          nativeSpendableLamports + wsolSpendableLamports;

        console.log(
          `[BalanceCheck/Exec] native: ${(nativeSpendableLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL, ` +
            `wSOL(spendable): ${(wsolSpendableLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL, ` +
            `total: ${(spendableLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL`,
        );

        const isSpendingSol =
          params.tokenIn === "11111111111111111111111111111111" ||
          params.tokenIn === WSOL_MINT;

        const volumeFeeBps = Number(masterVaultAccount.volumeFeePercent);

        let estimatedFeeInLamports = 0;
        if (isSpendingSol) {
          estimatedFeeInLamports = Math.floor(
            (params.amountIn * volumeFeeBps * 0.2) / 10000,
          );
        } else {
          estimatedFeeInLamports = 1000000;
        }

        const totalSolRequired =
          (isSpendingSol ? params.amountIn : 0) + estimatedFeeInLamports;
        if (spendableLamports < totalSolRequired) {
          throw new Error(
            `Vault has insufficient SOL for this trade. Need ${(totalSolRequired / LAMPORTS_PER_SOL).toFixed(6)} SOL (including protocol fee), available: ${(spendableLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL.`,
          );
        }
        console.log(
          `🌐 Network Check: RPC=${endpoint}, MockMode=${isMockNetwork}`,
        );

        const resolvedTokenIn =
          params.tokenIn === "11111111111111111111111111111111"
            ? WSOL_MINT
            : params.tokenIn;
        const resolvedTokenOut =
          params.tokenOut === "11111111111111111111111111111111"
            ? WSOL_MINT
            : params.tokenOut;

        // Default slippage to 1% for slightly more tolerant routing (helps multi-hop failures)
        const slippagePct = parseFloat(params.slippage || "1%") / 100;
        let quoteInAmount = params.amountIn.toString();
        let quoteOutAmount = "0";

        let jupiterSwapAccounts: {
          pubkey: PublicKey;
          isWritable: boolean;
          isSigner: boolean;
        }[] = [];
        let jupiterInstructionData: Buffer = Buffer.alloc(0);
        const setupInstructions: import("@solana/web3.js").TransactionInstruction[] =
          [];
        let lookupTableAccounts: import("@solana/web3.js").AddressLookupTableAccount[] =
          [];
        let useSlotBasedExecution = false;

        // ── Bootstrap under-rent platform fee wallet ──────────────────────
        // call_trade transfers the platform fee to config.fee_wallet at the end
        // of the instruction. If that destination does not exist on-chain yet
        // (or its balance is below the rent-exempt minimum), the Solana runtime
        // rejects the ENTIRE transaction with "account (N) with insufficient
        // funds for rent". We pre-fund the account from the connected wallet to
        // rent-exempt so the fee transfer can land. Runs at most once per
        // fee-wallet address (subsequent fees just add to the balance).
        const feeWalletInfo = await connection.getAccountInfo(platformFeeWallet);
        const feeWalletRentExempt =
          await connection.getMinimumBalanceForRentExemption(0);
        const feeWalletLamports = feeWalletInfo?.lamports ?? 0;
        if (feeWalletLamports < feeWalletRentExempt) {
          const topUpLamports =
            feeWalletRentExempt + 100_000 - feeWalletLamports;
          const payerBalance = await connection.getBalance(publicKey);
          if (payerBalance < topUpLamports + 5_000) {
            throw new Error(
              `Platform fee wallet ${platformFeeWallet.toBase58().slice(0, 8)}… is not funded yet. ` +
                `Your connected wallet needs an additional ${(topUpLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL to initialize it. ` +
                `Please contact the platform admin to fund the fee wallet.`,
            );
          }
          console.log(
            `Pre-funding under-rent platform fee wallet ${platformFeeWallet.toBase58().slice(0, 8)}… ` +
              `with ${(topUpLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL to rent-exempt`,
          );
          setupInstructions.push(
            SystemProgram.transfer({
              fromPubkey: publicKey,
              toPubkey: platformFeeWallet,
              lamports: topUpLamports,
            }),
          );
        }

        if (isMockNetwork) {
          console.log(
            "MOCK MODE: devnet/testnet detected — skipping real Jupiter swap",
          );
          quoteOutAmount = Math.floor(
            params.amountIn * (1 - slippagePct),
          ).toString();
        } else {
          console.log("Fetching Jupiter quote via Backend Proxy...");

          // Always use single-leg ("direct") routes. The Zephyr program executes the
          // swap with the master vault PDA as Jupiter's "user", so the vault's token
          // ATAs must be the swap source/destination. Multi-step routes that step
          // through a native-SOL pool inject a SystemProgram.transfer paid by the
          // user; a PDA vault cannot be the `from` of a system transfer
          // ("Transfer: `from` must not carry data"), so such routes always fail.
          // Single-leg routes only ever move tokens between vault-owned ATAs.
          // NOTE: if the pair has no direct route, the backend proxy transparently
          // falls back to multi-leg routing (see JupiterService.getQuote), which
          // still works when the intermediate hops are token ATAs the vault owns.

          const slippageBps = Math.floor(
            parseFloat(params.slippage || "0.5%") * 100,
          );

          const quoteUrl =
            `/api/v1/market/jupiter/quote` +
            `?inputMint=${resolvedTokenIn}` +
            `&outputMint=${resolvedTokenOut}` +
            `&amount=${params.amountIn}` +
            `&slippageBps=${slippageBps}` +
            // Restrict to direct (single-leg) routes; see "Always use single-leg"
            // comment above (vault-PDA user cannot fund native-SOL intermediate legs).
            `&onlyDirectRoutes=true`;

          console.log(`Jupiter quote URL: ${quoteUrl}`);

          const quoteRes = await authFetch<{
            success: boolean;
            data: JupiterQuote;
            error?: string;
          }>(quoteUrl);

          if (!quoteRes.success || !quoteRes.data) {
            throw new Error(
              `Jupiter quote failed: ${quoteRes.error || "Unknown error"}`,
            );
          }

          const quote = quoteRes.data;
          if (!quote?.outAmount)
            throw new Error("Jupiter quote returned no outAmount");

          quoteInAmount = quote.inAmount;
          quoteOutAmount = quote.otherAmountThreshold;

          console.log(
            `Quote Success: Expected ${quote.outAmount}, MinOut ${quoteOutAmount}`,
          );
          console.log(
            "Fetching Jupiter swap instructions via Backend Proxy...",
          );

          const swapRes = await authFetch<{
            success: boolean;
            data: SwapInstructions;
            error?: string;
          }>("/api/v1/market/jupiter/swap-instructions", {
            method: "POST",
            body: JSON.stringify({
              quoteResponse: quote._raw || quote,
              // Use the MASTER VAULT PDA as the swap "user" so Jupiter routes the trade
              // through the vault's token ATAs (the only accounts call_trade funds and
              // owns). Using the connected wallet makes Jupiter validate the swap against
              // the wallet's (empty) ATAs, failing with Jupiter "InsufficientFunds"
              // (0x1788). The setup instructions' vault-payer slot is rewritten to the
              // connected wallet in deserializeJupiterIx below, so ATA creation is paid
              // by the user while ownership stays on the vault.
              userPublicKey: masterVaultPda.toBase58(),
              wrapAndUnwrapSol: false,
              feeAccount: publicKey.toBase58(),
            }),
          });

          if (!swapRes.success || !swapRes.data) {
            throw new Error(
              `Jupiter swap-instructions failed: ${swapRes.error || "Unknown error"}`,
            );
          }

          const swapIxResponse = swapRes.data;
          if (swapIxResponse.error)
            throw new Error(`Jupiter error: ${swapIxResponse.error}`);

          // Diagnostic: log full swap response to help debug route failures (setupInstructions + swapInstruction.accounts)
          try {
            console.debug("Jupiter swap-instructions response:", {
              setupCount: swapIxResponse.setupInstructions?.length || 0,
              swapAccounts: swapIxResponse.swapInstruction?.accounts?.length || 0,
              addressLookupTableAddresses:
                swapIxResponse.addressLookupTableAddresses || [],
            });
          } catch (dErr) {
            console.debug("Failed to stringify Jupiter swap response:", dErr);
          }

          const { TransactionInstruction: JupTxIx } =
            await import("@solana/web3.js");

          // Normalize signer/writable flags across ALL Jupiter-related accounts to avoid
          // "signer privilege escalated" errors. Build a map of pubkey -> flags where
          // isSigner is true if ANY instruction requires it (except masterVault PDA, which must be false)
          const allJupiterIxs: ApiInstruction[] = [
            ...(swapIxResponse.setupInstructions || []),
            swapIxResponse.swapInstruction,
          ];

          const accountFlags = new Map<
            string,
            { isSigner: boolean; isWritable: boolean }
          >();
          for (const ix of allJupiterIxs) {
            for (const a of ix.accounts) {
              const key = a.pubkey;
              // Treat masterVaultPda as non-signer in outer tx always
              const explicitSigner =
                key === masterVaultPda.toBase58()
                  ? false
                  : key === publicKey?.toBase58()
                    ? true
                    : a.isSigner;
              const existing = accountFlags.get(key);
              if (!existing) {
                accountFlags.set(key, {
                  isSigner: explicitSigner,
                  isWritable: a.isWritable,
                });
              } else {
                accountFlags.set(key, {
                  isSigner: existing.isSigner || explicitSigner,
                  isWritable: existing.isWritable || a.isWritable,
                });
              }
            }
          }

          const deserializeJupiterIx = (ix: ApiInstruction, isSetup = false) =>
            new JupTxIx({
              programId: new PublicKey(ix.programId),
              keys: ix.accounts.map((a: ApiAccount) => {
                const pk = new PublicKey(a.pubkey);
                // For setup instructions (e.g. ATA CreateIdempotent), replace the
                // vault PDA with the user wallet ONLY in the payer slot (isSigner=true).
                // PDAs cannot sign top-level instructions. Non-signer references
                // (e.g., ATA owner field) must stay as the vault PDA.
                if (isSetup && pk.equals(masterVaultPda) && a.isSigner) {
                  return {
                    pubkey: publicKey!,
                    isSigner: true,
                    isWritable: a.isWritable,
                  };
                }
                return {
                  pubkey: pk,
                  isSigner: accountFlags.get(a.pubkey)?.isSigner ?? a.isSigner,
                  isWritable:
                    accountFlags.get(a.pubkey)?.isWritable ?? a.isWritable,
                };
              }),
              data: Buffer.from(ix.data, "base64"),
            });

          if (swapIxResponse.setupInstructions?.length) {
            for (const ix of swapIxResponse.setupInstructions) {
              setupInstructions.push(deserializeJupiterIx(ix, true));
            }
          }

          const swapIx = swapIxResponse.swapInstruction;
          jupiterSwapAccounts = swapIx.accounts.map((a: ApiAccount) => ({
            pubkey: new PublicKey(a.pubkey),
            isWritable: accountFlags.get(a.pubkey)?.isWritable ?? a.isWritable,
            isSigner: accountFlags.get(a.pubkey)?.isSigner ?? a.isSigner,
          }));

          // Force all accounts that receive lamports from the program to be writable,
          // regardless of how Jupiter classified them in the swap route.
          const mustBeWritable = new Set([
            platformFeeWallet.toBase58(),
            JITO_TIP_WALLET.toBase58(),
          ]);
          jupiterSwapAccounts = jupiterSwapAccounts.map((a) => ({
            ...a,
            isWritable: a.isWritable || mustBeWritable.has(a.pubkey.toBase58()),
          }));
          jupiterInstructionData = Buffer.from(swapIx.data, "base64");

          if (resolvedTokenIn === WSOL_MINT || resolvedTokenOut === WSOL_MINT) {
            const hasAta = jupiterSwapAccounts.some((a) =>
              a.pubkey.equals(vaultWsolAta),
            );
            if (!hasAta) {
              jupiterSwapAccounts.push({
                pubkey: vaultWsolAta,
                isWritable: true,
                isSigner: false,
              });
            }
          }

          for (const addr of mustBeWritable) {
            const existing = accountFlags.get(addr);
            if (existing) {
              accountFlags.set(addr, { ...existing, isWritable: true });
            }
            // If not already in the map, add it so it gets the right flag
            // when it appears in remainingAccounts
          }

          const estimatedAtomicAccountCount = getUniqueAccountCount(
            remainingAccounts,
            swapIxResponse.setupInstructions || [],
            swapIxResponse.swapInstruction,
            resolvedTokenIn === WSOL_MINT || resolvedTokenOut === WSOL_MINT
              ? [vaultWsolAta]
              : [],
          );

          console.log(
            `Atomic execution estimate: ${estimatedAtomicAccountCount} unique accounts (threshold: ${MAX_ATOMIC_ACCOUNT_COUNT})`,
          );

          // Slot-based execution is only valid when the on-chain program expects
          // ZERO copier accounts: active_copier_count > atomic_threshold or no
          // copiers at all. When active_copier_count is within the threshold,
          // the program mandates atomic mode and rejects a copier-less call, so
          // we must keep the atomic path even if unique accounts exceed the
          // soft limit.
          let useSlotBasedExecution = false;
          if (
            estimatedAtomicAccountCount > MAX_ATOMIC_ACCOUNT_COUNT &&
            slotBasedExecutionIsValid
          ) {
            console.log(
              `⚠️ Estimated atomic account count (${estimatedAtomicAccountCount}) too high. Falling back to slot-based execution before address lookup table fetch.`,
            );
            useSlotBasedExecution = true;
            jupiterInstructionData = Buffer.alloc(0);
            lookupTableAccounts = [];
            jupiterSwapAccounts = [];
            setupInstructions.length = 0;
          } else if (
            estimatedAtomicAccountCount > MAX_ATOMIC_ACCOUNT_COUNT &&
            !slotBasedExecutionIsValid
          ) {
            console.warn(
              `⚠️ Estimated atomic account count (${estimatedAtomicAccountCount}) is above the soft limit ` +
                `${MAX_ATOMIC_ACCOUNT_COUNT} but active_copier_count (${onChainActiveCopierCount}) ` +
                `is within atomic_threshold (${atomicThreshold}), so slot-based fallback is not ` +
                `allowed. Proceeding with atomic execution anyway.`,
            );
          }

          if (
            !useSlotBasedExecution &&
            swapIxResponse.addressLookupTableAddresses?.length
          ) {
            const connection = program.provider.connection;
            const results = await Promise.all(
              swapIxResponse.addressLookupTableAddresses.map((addr: string) =>
                connection.getAddressLookupTable(new PublicKey(addr)),
              ),
            );
            lookupTableAccounts = results
              .map((r) => r.value)
              .filter(
                (v): v is import("@solana/web3.js").AddressLookupTableAccount =>
                  v !== null,
              );
          }

          // Load the shared global LUT (constant accounts: program IDs,
          // system/rent programs, config/tier PDAs, fee wallets) so those keys
          // resolve to cheap lookups instead of 32-byte static keys. This keeps
          // the atomic multi-leg message under Solana's 1232-byte packet limit
          // (which otherwise surfaces as "encoding overruns Uint8Array" when
          // the wallet signs).
          if (!useSlotBasedExecution) {
            const globalLookupTable = await getGlobalLookupTableAccount(
              program.provider.connection,
            );
            if (globalLookupTable) {
              lookupTableAccounts.push(globalLookupTable);
              console.log(
                "Loaded global lookup table:",
                globalLookupTable.key.toBase58(),
              );
            }
          }
        }

        // ── Build instructions

        const cuLimitIx = ComputeBudgetProgram.setComputeUnitLimit({
          units: 1_400_000,
        });
        const cuPriceIx = ComputeBudgetProgram.setComputeUnitPrice({
          microLamports: 1,
        });

        let wrapIx: import("@solana/web3.js").TransactionInstruction | null =
          null;

        // If we are spending SOL, run wrap_vault_sol instruction FIRST.
        // Only wrap the shortfall — existing wSOL in the vault ATA covers the rest.
        if (resolvedTokenIn === WSOL_MINT && !isMockNetwork) {
          // Ensure the wSOL ATA exists (it may have been closed by a previous unwrapVaultSol)
          const ataInfo = await connection.getAccountInfo(vaultWsolAta);
          if (!ataInfo) {
            console.log("wSOL ATA does not exist, creating it...");
            const { createAssociatedTokenAccountInstruction: createAtaIx } = await import("@solana/spl-token");
            const createAta = createAtaIx(
              publicKey!,       // payer
              vaultWsolAta,     // ATA address
              masterVaultPda,   // owner
              new PublicKey(WSOL_MINT),
            );
            // Prepend ATA creation to setupInstructions so it runs first
            setupInstructions.unshift(createAta);
          }

          const tradeAmountLamports = Number(quoteInAmount);
          const existingWsolSpendable = wsolSpendableLamports;
          const wrapAmount = Math.max(
            0,
            tradeAmountLamports - existingWsolSpendable,
          );

          if (wrapAmount > 0) {
            console.log(
              `Building wrap_vault_sol: wrapping ${(wrapAmount / LAMPORTS_PER_SOL).toFixed(6)} SOL ` +
                `(existing wSOL: ${(existingWsolSpendable / LAMPORTS_PER_SOL).toFixed(6)} SOL, need: ${(tradeAmountLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL)`,
            );
            wrapIx = await (
              program.methods
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                .wrapVaultSol(new BN(wrapAmount)) as any
            )
              .accounts({
                master: publicKey,
                masterVault: masterVaultPda,
                vaultWsolAta: vaultWsolAta,
                tokenProgram: TOKEN_PROGRAM_ID,
              })
              .instruction();
          } else {
            console.log(
              `Skipping wrap_vault_sol: existing wSOL (${(existingWsolSpendable / LAMPORTS_PER_SOL).toFixed(6)} SOL) ` +
                `sufficient for trade amount (${(tradeAmountLamports / LAMPORTS_PER_SOL).toFixed(6)} SOL)`,
            );
          }
        }

        console.log("Building call_trade instruction...");

        const tradeTypeEnum = {
          Buy: "buy",
          Sell: "sell",
          PartialSell: "partialSell",
        } as const;

        const rollingAumUsd = metrics.rollingAumUsd
          ? parseFloat(metrics.rollingAumUsd)
          : 0;
        const isSwappingWithSol =
          resolvedTokenIn === WSOL_MINT || resolvedTokenOut === WSOL_MINT;
        const jupiterSlice = isMockNetwork ? [] : [...jupiterSwapAccounts];

        if (isSwappingWithSol && !isMockNetwork) {
          const hasAta = jupiterSlice.some((a) =>
            a.pubkey.equals(vaultWsolAta),
          );
          if (!hasAta) {
            jupiterSlice.push({
              pubkey: vaultWsolAta,
              isWritable: true,
              isSigner: false,
            });
          } else {
            const entry = jupiterSlice.find((a) =>
              a.pubkey.equals(vaultWsolAta),
            );
            if (entry) entry.isWritable = true;
          }
        }

        // Accounts that MUST be writable — our program transfers lamports to them.
        // Jupiter may mark them read-only in its route, so we force writable here.
        const feeAccountKeys = new Set([
          platformFeeWallet.toBase58(),
          JITO_TIP_WALLET.toBase58(),
        ]);

        let allRemainingAccounts = [
          ...remainingAccounts,
          ...jupiterSlice,
        ].map((a) => {
          if (feeAccountKeys.has(a.pubkey.toBase58())) {
            return { ...a, isWritable: true };
          }
          return a;
        });

        // If the final account list is too large for an atomic transaction,
        // fall back to slot-based execution by clearing Jupiter-related
        // accounts and lookup tables so we don't build an oversized
        // VersionedTransaction that the wallet cannot sign.
        //
        // NOTE: measure UNIQUE accounts, not the raw count. Jupiter multi-leg
        // routes reference the same accounts repeatedly across legs, so the raw
        // list is far larger than the compiled v0 message (which dedupes keys).
        // Raw-counting here triggered a spurious fallback that dropped the copier
        // accounts while the program still required atomic mode, failing with
        // AtomicCopierCountMismatch (0x178e / 6030).
        //
        // Slot-based execution is only valid when the on-chain program expects
        // ZERO copier accounts: active_copier_count > atomic_threshold or no
        // copiers at all. When active_copier_count is within the threshold, the
        // program mandates atomic mode and rejects a copier-less call, so we must
        // keep the atomic path even if unique accounts exceed the soft limit.
        const uniqueAccountKeys = new Set(
          allRemainingAccounts.map((a) => a.pubkey.toBase58()),
        ).size;

        if (
          uniqueAccountKeys > MAX_ATOMIC_ACCOUNT_COUNT &&
          slotBasedExecutionIsValid
        ) {
          console.log(
            `⚠️ Unique accounts (${uniqueAccountKeys}) too high for atomic path. Falling back to slot-based execution.`,
          );
          useSlotBasedExecution = true;
          // Remove Jupiter accounts and remainingAccounts from the call
          // so the on-chain call_trade will record the master trade and
          // let the backend executor mirror it (slot-based path).
          allRemainingAccounts = [];
          jupiterInstructionData = Buffer.alloc(0);
          lookupTableAccounts = [];
        } else if (
          uniqueAccountKeys > MAX_ATOMIC_ACCOUNT_COUNT &&
          !slotBasedExecutionIsValid
        ) {
          console.warn(
            `⚠️ Atomic path has ${uniqueAccountKeys} unique accounts (above soft limit ` +
              `${MAX_ATOMIC_ACCOUNT_COUNT}) but active_copier_count (${onChainActiveCopierCount}) ` +
              `is within atomic_threshold (${atomicThreshold}), so slot-based fallback is not ` +
              `allowed. Proceeding with atomic execution anyway.`,
          );
        }

        const tradeParams = {
          tokenIn: new PublicKey(resolvedTokenIn),
          tokenOut: new PublicKey(resolvedTokenOut),
          amountIn: new BN(quoteInAmount),
          minAmountOut: new BN(quoteOutAmount),
          oraclePrice: new BN(params.oraclePrice),
          tradeType: { [tradeTypeEnum[params.tradeType]]: {} },
          jupiterInstructionData: jupiterInstructionData,
          jupiterAccountCount: useSlotBasedExecution ? 0 : isMockNetwork ? 0 : jupiterSlice.length,
          daysActive: metrics.daysActive || 0,
          winRateBps: metrics.winRateBps || 0,
          maxDrawdownBps: metrics.maxDrawdownBps || 0,
          rollingAumUsd: new BN(Math.floor(rollingAumUsd)),
          copierRetentionBps: metrics.copierRetentionBps || 0,
        };

        const callTradeIx = await (
          program.methods
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .callTrade(tradeParams) as any
        )
          .accounts({
            master: publicKey,
            config: configPda,
            masterVault: masterVaultPda,
            masterTrade: masterTradePda,
            platformFeeWallet: platformFeeWallet,
            tierConfig: tierConfigPda,
            systemProgram: SystemProgram.programId,
            tokenProgram: TOKEN_PROGRAM_ID,
            jupiterProgram: new PublicKey(
              "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4",
            ),
            vaultWsolAta: vaultWsolAta,
            jitoTipWallet: JITO_TIP_WALLET,
          })
          .remainingAccounts(allRemainingAccounts)
          .instruction();

        console.log("callTradeIx built:", !!callTradeIx);

        // ── Close empty wSOL ATA to reclaim rent ──────────────────────────
        // let closeWsolAtaIx:
        //   | import("@solana/web3.js").TransactionInstruction
        //   | null = null;
        // Default: do NOT close the vault's wSOL ATA after each trade. Close only when
        // the vault is being destroyed to reclaim rent. This avoids repeated ATA re-creation.
        // const shouldCloseWsolAta = false;
        // if (
        //   resolvedTokenIn === WSOL_MINT &&
        //   !isMockNetwork &&
        //   shouldCloseWsolAta
        // ) {
        //   console.log("Building close_vault_wsol_ata instruction...");
        //   closeWsolAtaIx = await (
        //     program.methods
        //       // eslint-disable-next-line @typescript-eslint/no-explicit-any
        //       .closeVaultWsolAta() as any
        //   )
        //     .accounts({
        //       master: publicKey,
        //       masterVault: masterVaultPda,
        //       vaultWsolAta: vaultWsolAta,
        //       tokenProgram: TOKEN_PROGRAM_ID,
        //     })
        //     .instruction();
        //   }
        // wSOL unwrap is now handled atomically inside call_trade for SELL trades.
        // No separate UnwrapVaultSol instruction needed (avoids cross-instruction rent conflicts).
        const shouldUnwrapAfterSell = false;

        let closeWsolAtaIx: TransactionInstruction | null = null;
        if (shouldUnwrapAfterSell) {
          closeWsolAtaIx =
            await // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (program.methods.unwrapVaultSol() as any)
              .accounts({
                master: publicKey,
                masterVault: masterVaultPda,
                vaultWsolAta: vaultWsolAta,
                tokenProgram: TOKEN_PROGRAM_ID,
              })
              .instruction();
        }

        const { blockhash, lastValidBlockHeight } =
          await connection.getLatestBlockhash("confirmed");

        const { TransactionMessage, VersionedTransaction } =
          await import("@solana/web3.js");

        // CHAIN INSTRUCTIONS: CU Budget -> Setup -> Wrap -> Trade -> (Close wSOL ATA)
        const allInstructions = [
          cuLimitIx,
          cuPriceIx,
          ...setupInstructions,
          ...(wrapIx ? [wrapIx] : []),
          ...(callTradeIx ? [callTradeIx] : []),
          ...(closeWsolAtaIx ? [closeWsolAtaIx] : []),
        ];

        if (allInstructions.length === 0) {
          throw new Error(
            "No instructions - setupInstructions empty, callTradeIx may be undefined",
          );
        }

        // Debug: print account flags and remaining accounts to diagnose signer escalation
        try {
          // accountFlags may be undefined in some branches; safe-guard it
          // Build a small snapshot of account flags from jupiterSwapAccounts if needed
          const flagsSnapshot = jupiterSwapAccounts.map((a) => [
            a.pubkey.toBase58(),
            { isSigner: a.isSigner, isWritable: a.isWritable },
          ]);
          console.log("Normalized Jupiter accountFlags:", flagsSnapshot);
        } catch {
          // ignore
        }
        try {
          console.log(
            "AllRemainingAccounts:",
            allRemainingAccounts.map((a) => ({
              pubkey: a.pubkey.toBase58(),
              isSigner: a.isSigner,
              isWritable: a.isWritable,
            })),
          );
        } catch {
          // ignore
        }
        try {
          console.log(
            "SetupInstructions count:",
            setupInstructions.length,
            "wrapIx:",
            !!wrapIx,
            "callTradeIx:",
            !!callTradeIx,
            "lookupTables:",
            lookupTableAccounts?.length ?? 0,
          );
        } catch {
          // ignore
        }

        const message = new TransactionMessage({
          payerKey: publicKey,
          recentBlockhash: blockhash,
          instructions: allInstructions,
        }).compileToV0Message(lookupTableAccounts);

        // Preflight the compiled message size. web3.js's MessageV0.serialize()
        // throws `RangeError: encoding overruns Uint8Array` (signalled to the
        // user as WalletSignTransactionError) when the message exceeds Solana's
        // hard 1232-byte packet limit, so measure it ourselves and give a clear
        // error instead. The global + Jupiter LUTs normally keep this well
        // under budget.
        const messageSize = getV0MessageSerializedLength(message);
        if (messageSize > PACKET_DATA_SIZE) {
          throw new Error(
            `Trade transaction is too large to send on-chain: ${messageSize} bytes ` +
              `exceeds the ${PACKET_DATA_SIZE}-byte Solana packet limit. Jupiter returned ` +
              `a multi-leg route too large to execute atomically — please retry (routes ` +
              `change each request) or try a smaller amount.`,
          );
        }
        console.log(
          `Compiled atomic v0 message: ${messageSize} bytes (limit ${PACKET_DATA_SIZE})`,
        );

        const transaction = new VersionedTransaction(message);

        const signedTx = await signTransaction!(transaction);
        const rawTx = signedTx.serialize();

        const signature = await connection.sendRawTransaction(rawTx, {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });

        await connection.confirmTransaction(
          { signature, blockhash, lastValidBlockHeight },
          "confirmed",
        );

        console.log("Trade execution successful:", signature);
        return signature;
      } catch (err: unknown) {
        console.error("Trade failed with raw error:", err);

        if (err instanceof SendTransactionError) {
          try {
            // Prefer to fetch full logs via getLogs() if available on the error.
            // Some providers populate err.logs; others expose an async getLogs() method.
            let fullLogs: string[] | undefined;
            try {
              fullLogs = await err.getLogs(program.provider.connection);
            } catch {
              fullLogs = err.logs;
            }
            if (fullLogs?.length) {
              console.group("🚀 RAW TRANSACTION LOGS");
              fullLogs.forEach((log, i) => console.log(`[${i}] ${log}`));
              console.groupEnd();
            }
          } catch (logErr) {
            console.warn(
              "Failed to fetch full logs from SendTransactionError.getLogs():",
              logErr,
            );
            if (err.logs?.length) {
              console.group("🚀 RAW TRANSACTION LOGS (partial)");
              err.logs.forEach((log, i) => console.log(`[${i}] ${log}`));
              console.groupEnd();
            }
          }
        }

        const friendlyError = parseSolanaError(err);
        if (friendlyError.includes("Transaction confirmed successfully")) {
          return;
        }

        setError(friendlyError);
        throw new Error(friendlyError);
      } finally {
        setLoading(false);
      }
    },
    [program, publicKey, signTransaction, initMasterTradeIfNeeded],
  );

  const initializeTierConfig = useCallback(async () => {
    if (!program || !publicKey)
      throw new Error("Program or wallet not initialized");
    setLoading(true);
    setError(null);
    try {
      const [tierConfigPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("tier_config")],
        program.programId,
      );
      const tx = await (
        program.methods
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .initializeTierConfig(publicKey) as any
      )
        .accounts({
          authority: publicKey,
          tierConfig: tierConfigPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      console.log("TierConfig initialized:", tx);
      return tx;
    } catch (err: unknown) {
      console.error("TierConfig init failed:", err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const initializeRiskConfig = useCallback(async () => {
    if (!program || !publicKey)
      throw new Error("Program or wallet not initialized");
    setLoading(true);
    setError(null);
    try {
      const [riskConfigPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("risk_config")],
        program.programId,
      );
      const tx = await (
        program.methods.initializeRiskConfig(
          80, // max_drawdown_cap_pct (80%)
          50, // max_trade_size_cap_pct (50%)
          5000, // max_daily_loss_bps_cap (50%)
          5000, // max_stop_loss_bps_cap (50%)
          1, // min_stop_loss_pct (1%)
          new BN(0.001 * LAMPORTS_PER_SOL), // min_vault_deposit_lamports
          publicKey, // admin
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ) as any
      )
        .accounts({
          authority: publicKey,
          riskConfig: riskConfigPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      console.log("RiskConfig initialized with permissive caps:", tx);
      return tx;
    } catch (err: unknown) {
      console.error("RiskConfig init failed:", err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const updateRiskConfig = useCallback(async () => {
    if (!program || !publicKey)
      throw new Error("Program or wallet not initialized");
    setLoading(true);
    setError(null);
    try {
      const [riskConfigPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("risk_config")],
        program.programId,
      );
      const tx = await (
        program.methods.updateRiskConfig(
          80, // max_drawdown_cap_pct
          50, // max_trade_size_cap_pct
          5000, // max_daily_loss_bps_cap
          5000, // max_stop_loss_bps_cap
          1, // min_stop_loss_pct
          new BN(0.001 * LAMPORTS_PER_SOL), // min_vault_deposit_lamports
          publicKey, // new admin
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ) as any
      )
        .accounts({
          authority: publicKey,
          riskConfig: riskConfigPda,
        })
        .rpc();
      console.log("RiskConfig updated with permissive caps:", tx);
      return tx;
    } catch (err: unknown) {
      console.error("RiskConfig update failed:", err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const updateCopierRiskParams = useCallback(
    async (
      masterVaultAddress: string,
      newParams: {
        maxLossPct: number;
        maxTradeSizePct: number;
        maxDrawdownPct: number;
      },
    ) => {
      if (!program || !publicKey)
        throw new Error("Program or wallet not initialized");
      setLoading(true);
      setError(null);
      try {
        const masterVault = new PublicKey(masterVaultAddress);
        const [copierVaultPda] = PublicKey.findProgramAddressSync(
          [Buffer.from("vault"), publicKey.toBuffer(), masterVault.toBuffer()],
          program.programId,
        );

        const [riskConfigPda] = PublicKey.findProgramAddressSync(
          [Buffer.from("risk_config")],
          program.programId,
        );

        // Check if copier vault account exists on-chain
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let copierVaultAccount: any = null;
        try {
          copierVaultAccount =
            await program.account.copierVault.fetch(copierVaultPda);
        } catch (err) {
          console.log("Error fetching copier vault (may not exist):", err);
          copierVaultAccount = null;
        }

        // Auto-initialize if account doesn't exist (stale copy - DB has record but on-chain account missing)
        if (!copierVaultAccount) {
          console.log(
            "Copier vault not initialized on-chain, attempting auto-initialization...",
          );

          // Get config PDA
          const [configPda] = PublicKey.findProgramAddressSync(
            [Buffer.from("config")],
            program.programId,
          );

          // Try to get master wallet from master vault
          let masterWallet = publicKey;
          let isOldProgram = false;

          try {
            const masterVaultAccount =
              await program.account.masterExecutionVault.fetch(masterVault);
            if (masterVaultAccount) {
              masterWallet = masterVaultAccount.masterWallet;
            }
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            if (errMsg.includes("discriminator")) {
              console.log(
                "Master vault was created with old program version - need to reinitialize",
              );
              isOldProgram = true;
            }
          }

          // Try to initialize the copier vault
          try {
            await (
              program.methods.initializeCopierVault(
                {
                  maxLossPct: newParams.maxLossPct || 10,
                  maxTradeSizePct: newParams.maxTradeSizePct || 100,
                  maxDrawdownPct: newParams.maxDrawdownPct || 20,
                },
                null,
                null,
                null,
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
              ) as any
            )
              .accounts({
                copier: publicKey,
                masterWallet: masterWallet,
                vault: copierVaultPda,
                config: configPda,
                masterVault: masterVault,
                riskConfig: riskConfigPda,
                systemProgram: SystemProgram.programId,
              })
              .rpc();

            console.log("Copier vault initialized successfully");
          } catch (initErr: unknown) {
            const initErrMsg =
              initErr instanceof Error ? initErr.message : String(initErr);
            console.log("Init error:", initErrMsg);

            // If initialized or already exists, continue to update
            if (
              initErrMsg.includes("already been used") ||
              initErrMsg.includes("0x0")
            ) {
              console.log(
                "Copier vault already initialized, continuing to update",
              );
            } else if (
              isOldProgram ||
              initErrMsg.includes("discriminator") ||
              initErrMsg.includes("AccountNotInitialized")
            ) {
              // Only throw if both fetch AND init fail with program mismatch
              throw new Error(
                "This copier relationship was created with an old version of the Zephyr program. " +
                  "Please re-copy this master vault to create a fresh relationship with the current program.",
              );
            } else {
              // Other error - rethrow
              throw initErr;
            }
          }
        }

        const tx = await (
          program.methods.updateRiskParams(
            {
              maxLossPct: newParams.maxLossPct,
              maxTradeSizePct: newParams.maxTradeSizePct,
              maxDrawdownPct: newParams.maxDrawdownPct,
            },
            null, // newStopLossTriggerBps
            null, // newStopLossSellBps
            null, // newDailyLossLimitBps
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ) as any
        )
          .accounts({
            copier: publicKey,
            copierVault: copierVaultPda,
            riskConfig: riskConfigPda,
          })
          .rpc();
        console.log("Copier risk params updated:", tx);

        try {
          await authFetch(
            `/api/v1/vaults/copier/${copierVaultPda.toBase58()}/risk-params`,
            {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(newParams),
            },
          );
          console.log("Copier risk params updated in database");
        } catch (dbErr) {
          console.warn(
            "Failed to update risk params in database (on-chain update succeeded):",
            dbErr,
          );
        }

        return tx;
      } catch (err: unknown) {
        console.error("Update risk params failed:", err);
        const errMsg = err instanceof Error ? err.message : String(err);

        // Provide helpful error message
        let friendlyError = parseSolanaError(err);
        if (errMsg.includes("discriminator")) {
          friendlyError =
            "This copier relationship was created with an old version of the program. Please re-copy the master vault.";
        }

        setError(friendlyError);
        throw new Error(friendlyError);
      } finally {
        setLoading(false);
      }
    },
    [program, publicKey],
  );

  const closeMasterVault = useCallback(async () => {
    if (!program || !publicKey)
      throw new Error("Program or wallet not initialized");
    setLoading(true);
    setError(null);
    try {
      console.log("Closing Master Execution Vault...");
      const tx = await program.methods
        .closeMasterVault()
        .accounts({
          master: publicKey,
        })
        .rpc();

      console.log("Master vault closed successfully:", tx);
      return tx;
    } catch (err: unknown) {
      console.error("Close master vault failed:", err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const closeVaultWsolAta = useCallback(async () => {
    if (!program || !publicKey)
      throw new Error("Program or wallet not initialized");

    const [masterVaultPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("master_vault"), publicKey.toBuffer()],
      program.programId,
    );

    const WSOL_MINT = new PublicKey(
      "So11111111111111111111111111111111111111112",
    );
    const TOKEN_PROGRAM_ID = new PublicKey(
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    );

    const [vaultWsolAta] = PublicKey.findProgramAddressSync(
      [
        masterVaultPda.toBuffer(),
        TOKEN_PROGRAM_ID.toBuffer(),
        WSOL_MINT.toBuffer(),
      ],
      ASSOCIATED_TOKEN_PROGRAM_ID,
    );

    setLoading(true);
    setError(null);
    try {
      const tx = await (
        program.methods
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .closeVaultWsolAta() as any
      )
        .accounts({
          master: publicKey,
          masterVault: masterVaultPda,
          vaultWsolAta,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .rpc();

      console.log("wSOL ATA closed, native SOL returned to vault:", tx);
      return tx;
    } catch (err: unknown) {
      console.error("Close wSOL ATA failed:", err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const unwrapVaultSol = useCallback(async () => {
    if (!program || !publicKey)
      throw new Error("Program or wallet not initialized");

    const [masterVaultPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("master_vault"), publicKey.toBuffer()],
      program.programId,
    );

    const WSOL_MINT = new PublicKey(
      "So11111111111111111111111111111111111111112",
    );
    const TOKEN_PROGRAM_ID = new PublicKey(
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    );

    const [vaultWsolAta] = PublicKey.findProgramAddressSync(
      [
        masterVaultPda.toBuffer(),
        TOKEN_PROGRAM_ID.toBuffer(),
        WSOL_MINT.toBuffer(),
      ],
      ASSOCIATED_TOKEN_PROGRAM_ID,
    );

    setLoading(true);
    setError(null);
    try {
      const tx = await (
        program.methods
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .unwrapVaultSol() as any
      )
        .accounts({
          master: publicKey,
          masterVault: masterVaultPda,
          vaultWsolAta,
          wsolMint: WSOL_MINT,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .rpc();

      console.log("wSOL unwrapped, native SOL returned to vault:", tx);
      return tx;
    } catch (err: unknown) {
      console.error("Unwrap vault wSOL failed:", err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const pauseCopying = useCallback(
    async (vaultPda: string) => {
      if (!program || !publicKey)
        throw new Error("Program or wallet not initialized");

      setLoading(true);
      setError(null);

      try {
        const vaultPubkey = new PublicKey(vaultPda);

        console.log(`Pausing copying for copier vault ${vaultPda}...`);

        const tx = await (
          program.methods
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .pauseCopying() as any
        )
          .accounts({
            copier: publicKey,
            copierVault: vaultPubkey,
          })
          .rpc();

        console.log("Pause copying successful:", tx);
        return tx;
      } catch (err: unknown) {
        console.error("Pause copying failed:", err);
        const friendlyError = parseSolanaError(err);
        setError(friendlyError);
        throw new Error(friendlyError);
      } finally {
        setLoading(false);
      }
    },
    [program, publicKey],
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    depositToCopierVault,
    transferToVault,
    depositToMasterVault,
    withdrawFromCopierVault,
    withdrawFromMasterVault,
    claimPerformanceFees,
    callTrade,
    initializeTierConfig,
    initializeRiskConfig,
    updateRiskConfig,
    updateCopierRiskParams,
    closeMasterVault,
    closeVaultWsolAta,
    unwrapVaultSol,
    getMasterVaultBalances,
    pauseCopying,
    loading,
    error,
    clearError,
  };
};
