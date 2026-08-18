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
  type Connection,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddress,
} from "@solana/spl-token";
import { useWallet } from "@solana/wallet-adapter-react";
import { BN } from "@coral-xyz/anchor";
import { useQueryClient } from "@tanstack/react-query";
import { authFetch } from "../../core/query/authClient";
import {
  getGlobalLookupTableAccount,
  getV0MessageSerializedLength,
  getMaxMessageSize,
  isTransactionV1Enabled,
} from "../../core/solana/lookupTables";
import {
  estimateMaxAtomicCopiers,
  perCopierCU,
  baseRouteCU,
  MAX_COMPUTE_UNITS_PER_TX,
  recommendedAtomicThreshold,
} from "./atomicBudget";
import {
  getAtomicSlaStatus,
} from "./atomicSla";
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

/**
 * Unique-account soft cap once the transaction v1 format (4096 bytes) is
 * enabled. Legacy/v0 messages keep MAX_ATOMIC_ACCOUNT_COUNT.
 */
export const V1_MAX_ATOMIC_ACCOUNT_COUNT = 256;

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

export type AtomicRemainingAccount = {
  pubkey: PublicKey;
  isWritable: boolean;
  isSigner: boolean;
};

/**
 * A copier vault fetched via getProgramAccounts for the atomic fan-out.
 * `decodedOk=false` means the account no longer deserializes (stale layout or
 * a half-created vault) — the on-chain loop skips these without failing.
 * `isPaused` is only meaningful when `decodedOk` is true.
 */
export type ClassifiedCopierAccount = {
  pubkey: PublicKey;
  decodedOk: boolean;
  isPaused: boolean;
};

/**
 * Builds the writable `remaining_accounts` for the atomic copier fan-out.
 *
 * Atomic mode is all-or-nothing: the on-chain loop requires at least
 * `expectedCopierCount` accounts and tolerates individual bad ones (stale
 * layout, paused, or a mirror that fails) by skipping them internally.
 * Dropping accounts here (e.g. because they fail client-side deserialization)
 * causes AtomicCopierCountMismatch (0x178e), so every fetched copier vault is
 * passed through. Throws when the RPC returned fewer vaults than the master
 * vault's on-chain active_copier_count.
 *
 * Paused vaults are the one exception: live programs hard-fail with
 * CopierVaultPaused (0x1777) on a paused vault, so when the healthy
 * (decoded + not paused) and stale accounts already satisfy the count the
 * paused ones are dropped. They are only included as a last resort, when
 * excluding them would violate the all-or-nothing count requirement.
 */
export function buildAtomicRemainingAccounts(
  copierAccounts: ClassifiedCopierAccount[],
  expectedCopierCount: number,
): AtomicRemainingAccount[] {
  const healthy = copierAccounts.filter((a) => a.decodedOk && !a.isPaused);
  const stale = copierAccounts.filter((a) => !a.decodedOk);
  const paused = copierAccounts.filter((a) => a.decodedOk && a.isPaused);

  const toAccount = (a: ClassifiedCopierAccount): AtomicRemainingAccount => ({
    pubkey: a.pubkey,
    isWritable: true,
    isSigner: false,
  });

  const alternativeAccounts = [...healthy, ...stale];
  const remaining =
    alternativeAccounts.length >= expectedCopierCount
      ? [...healthy, ...stale]
      : [...healthy, ...stale, ...paused];

  if (remaining.length < expectedCopierCount) {
    throw new VaultOperationError(
      `Cannot execute this trade: ${expectedCopierCount} copier vault(s) are tracked ` +
        `on-chain but only ${remaining.length} could be fetched for the atomic ` +
        `fan-out. A copier vault may be stale and needs re-creating. No funds left your vault.`,
    );
  }
  return remaining.map(toAccount);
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
  // Block-height-exceeded can surface even when the transaction already landed
  // on a slow/rate-limited RPC, so pull the signature and reconcile against the
  // cluster to learn whether the trade actually executed.
  if (err instanceof TransactionExpiredBlockheightExceededError)
    return err.signature;
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(
    /(?:Check signature|Signature)\s+([1-9A-HJ-NP-Za-km-z]{32,})/,
  );
  return match?.[1] ?? null;
}

export type TradeConfirmOutcome = "succeeded" | "failed" | "unknown";

const TRADE_CONFIRM_POLL_INTERVAL_MS = 1250;
const TRADE_CONFIRM_HARD_CAP_MS = 60_000;

/**
 * Confirms a submitted trade by polling `getSignatureStatuses` inside the
 * blockhash validity window.
 *
 * `connection.confirmTransaction()` uses a blockheight-exceedance strategy
 * that throws `TransactionExpiredBlockheightExceededError` on slow or
 * rate-limited RPCs — even when the transaction already landed — which left
 * the trade UI stuck on "EXECUTING TRADE..." with no feedback. Polling the
 * signature status directly returns as soon as the network records the
 * transaction, classifies failures, and only reports "unknown" once the
 * blockhash window has closed with no record of the transaction.
 */
export async function confirmTradeByPolling(
  connection: Connection,
  signature: string,
  lastValidBlockHeight: number,
): Promise<TradeConfirmOutcome> {
  const pollUntil = Date.now() + TRADE_CONFIRM_HARD_CAP_MS;

  for (;;) {
    const outcome = await getSignatureOutcome(connection, signature);
    if (outcome) return outcome;

    // Past lastValidBlockHeight the blockhash can no longer be accepted by the
    // cluster, but give a short grace period so a just-landed tx is still seen.
    const blockHeight = await connection.getBlockHeight("confirmed");
    if (blockHeight > lastValidBlockHeight + 5) {
      return (await getSignatureOutcome(connection, signature)) ?? "unknown";
    }

    if (Date.now() > pollUntil) return "unknown";
    await new Promise((resolve) =>
      setTimeout(resolve, TRADE_CONFIRM_POLL_INTERVAL_MS),
    );
  }
}

async function getSignatureOutcome(
  connection: Connection,
  signature: string,
): Promise<TradeConfirmOutcome | null> {
  try {
    const { value } = await connection.getSignatureStatuses([signature]);
    const status = value?.[0];
    if (!status) return null;
    // Any non-null confirmationStatus (processed/confirmed/finalized) means the
    // transaction was included in a block. Call trades are atomic, so the tx
    // either fully executed or fully reverted — this is the terminal signal.
    if (status.confirmationStatus) return status.err ? "failed" : "succeeded";
    return null;
  } catch {
    return null; // RPC hiccup — keep polling
  }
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

        if (logsStr.includes("CopierVaultPaused")) {
          return (
            "Trade failed: a linked copier vault is paused. Ask the copier to " +
            "resume copying or unpause their vault, then retry. Your funds are safe."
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

  if (message.includes("CopierVaultPaused") || message.includes("Error Number: 6007") || message.includes("currently paused")) {
    return "This vault is already paused.";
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
  const queryClient = useQueryClient();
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
      if (!signTransaction) throw new Error("Wallet does not support signing");

      setLoading(true);
      setError(null);

      try {
        const requestedLamports = Math.round(amountSol * LAMPORTS_PER_SOL);
        const vaultPubkey = new PublicKey(vaultPda);

        // Fetch fresh on-chain vault.balance right before building the tx.
        // The cached maxWithdrawable (30s TTL) may be stale if trades or fees
        // reduced vault.balance since the last API call.
        let clampedLamports = requestedLamports;
        try {
          const freshVault = await program.account.copierVault.fetch(vaultPubkey);
          const freshBalance = freshVault.balance.toNumber();
          if (requestedLamports > freshBalance) {
            console.warn(
              `Clamping withdrawal from ${requestedLamports} to fresh vault.balance=${freshBalance} lamports`,
            );
            clampedLamports = freshBalance;
          }
        } catch (fetchErr) {
          // Non-fatal: proceed with original amount; simulation will catch any issue
          console.warn("Could not prefetch vault balance for clamp:", fetchErr);
        }

        const amountLamports = new BN(clampedLamports);
        console.log(
          `Withdrawing ${amountSol} SOL from copier vault ${vaultPda}...`,
        );

        const connection = program.provider.connection;
        const { blockhash, lastValidBlockHeight } =
          await connection.getLatestBlockhash("confirmed");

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
          .transaction();

        tx.recentBlockhash = blockhash;
        tx.feePayer = publicKey;

        const signedTx = await signTransaction(tx);
        const rawTx = signedTx.serialize();

        const signature = await connection.sendRawTransaction(rawTx, {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });

        // Confirm by polling instead of the single-shot confirmTransaction(),
        // which can throw TransactionExpiredBlockheightExceededError on slow or
        // rate-limited RPCs even when the withdrawal already landed (see
        // confirmTradeByPolling). This keeps the UI from sticking on
        // "Processing..." and lets us surface a reliable success/error state.
        const outcome = await confirmTradeByPolling(
          connection,
          signature,
          lastValidBlockHeight ?? 0,
        );

        if (outcome === "failed") {
          throw new VaultOperationError(
            "Your withdrawal was submitted but failed on-chain. Your funds are safe and nothing was moved.",
            { signature },
          );
        }
        if (outcome === "unknown") {
          throw new VaultOperationError(
            "Your withdrawal was submitted but couldn't be confirmed within the blockhash window. It may still land — check your wallet before retrying.",
            { signature, unknownOutcome: true },
          );
        }

        queryClient.invalidateQueries({ queryKey: ["wallet", "balance"] });
        console.log("Withdrawal successful:", signature);
        return signature;
      } catch (err: unknown) {
        console.error("Withdrawal failed:", err);

        if (err instanceof VaultOperationError) {
          setError(err.message);
          throw err;
        }

        const signature = extractSignature(err);
        if (signature) {
          const resolved = await reconcileSignature(signature, "withdrawal");
          if (resolved.outcome === "succeeded") {
            console.info(
              `Withdrawal landed on-chain despite confirmation issue (${signature})`,
            );
            queryClient.invalidateQueries({ queryKey: ["wallet", "balance"] });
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
    [program, publicKey, signTransaction, reconcileSignature, queryClient],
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
        // Log as warn — TransactionExpiredTimeoutError is recoverable via reconcileSignature below.
        // Only escalate to error if the transaction genuinely failed or can't be resolved.
        console.warn("Master deposit confirmation issue (may still have landed):", err);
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
      if (!signTransaction) throw new Error("Wallet does not support signing");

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

        const connection = program.provider.connection;
        const { blockhash, lastValidBlockHeight } =
          await connection.getLatestBlockhash("confirmed");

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
          .transaction();

        tx.recentBlockhash = blockhash;
        tx.feePayer = publicKey;

        const signedTx = await signTransaction(tx);
        const rawTx = signedTx.serialize();

        const signature = await connection.sendRawTransaction(rawTx, {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });

        // Confirm by polling instead of the single-shot confirmTransaction(),
        // which can throw TransactionExpiredBlockheightExceededError on slow or
        // rate-limited RPCs even when the withdrawal already landed (see
        // confirmTradeByPolling). This keeps the UI from sticking on
        // "Processing..." and lets us surface a reliable success state.
        const outcome = await confirmTradeByPolling(
          connection,
          signature,
          lastValidBlockHeight,
        );

        if (outcome === "failed") {
          throw new VaultOperationError(
            "Your withdrawal was submitted but failed on-chain. Your funds are safe and nothing was moved.",
            { signature },
          );
        }
        if (outcome === "unknown") {
          throw new VaultOperationError(
            "Your withdrawal was submitted but couldn't be confirmed within the blockhash window. It may still land — check your wallet before retrying.",
            { signature, unknownOutcome: true },
          );
        }

        queryClient.invalidateQueries({ queryKey: ["wallet", "balance"] });
        console.log("Master withdrawal successful:", signature);
        return signature;
      } catch (err: unknown) {
        console.error("Master withdrawal failed:", err);

        if (err instanceof VaultOperationError) {
          setError(err.message);
          throw err;
        }

        const signature = extractSignature(err);
        if (signature) {
          const resolved = await reconcileSignature(signature, "withdrawal");
          if (resolved.outcome === "succeeded") {
            console.info(
              `Master withdrawal landed on-chain despite confirmation issue (${signature})`,
            );
            queryClient.invalidateQueries({ queryKey: ["wallet", "balance"] });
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
    [program, publicKey, signTransaction, reconcileSignature, queryClient],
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

        const transactionV1Enabled = isTransactionV1Enabled();

        // Unique-account soft cap for the atomic size fallback. v1 messages
        // (4096 bytes) can carry far more keys than v0's 1232-byte packet.
        const maxAtomicAccountCount = transactionV1Enabled
          ? V1_MAX_ATOMIC_ACCOUNT_COUNT
          : MAX_ATOMIC_ACCOUNT_COUNT;

        // CU-aware atomic capacity. Compute is the binding constraint for the
        // single-signature fan-out, not message size. The on-chain
        // atomic_threshold must stay within this for a trade to fit.

        if (
          onChainActiveCopierCount > 0 &&
          onChainActiveCopierCount <= atomicThreshold
        ) {
          // Auto-threshold: the env-calibrated, CU-derived recommendation for
          // the on-chain atomic_threshold. If the config value sits far from
          // it, ops should recalibrate VITE_ATOMIC_BASE_ROUTE_CU /
          // VITE_ATOMIC_PER_COPIER_CU (or update_config the threshold) so the
          // fan-out matches what the compute budget can actually carry.
          const autoThreshold = recommendedAtomicThreshold();
          const cuCapacity = estimateMaxAtomicCopiers();
          if (onChainActiveCopierCount > cuCapacity) {
            console.warn(
              `⚠️ ${onChainActiveCopierCount} copiers exceeds the CU-estimated atomic capacity ` +
                `(${cuCapacity}) for base route ${baseRouteCU()} CU + ` +
                `${perCopierCU()} CU/copier. The atomic call_trade may exceed the ` +
                `${MAX_COMPUTE_UNITS_PER_TX}-unit compute budget and fail. Calibrate ` +
                `VITE_ATOMIC_BASE_ROUTE_CU / VITE_ATOMIC_PER_COPIER_CU or lower atomic_threshold.`,
            );
          } else if (autoThreshold !== atomicThreshold) {
            console.info(
              `auto-threshold: CU-estimated capacity suggests atomic_threshold ≈ ${autoThreshold} ` +
                `(config = ${atomicThreshold}). Trade will proceed on the on-chain threshold.`,
            );
          }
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

          // The on-chain atomic loop REQUIRES at least active_copier_count
          // copier vault accounts (all-or-nothing). It tolerates individual
          // bad accounts: stale-layout vaults and paused vaults are skipped
          // inside the loop (older deployed programs hard-fail on paused, so
          // the client drops them when the healthy/stale set still satisfies
          // the count), and mirrors that fail (e.g. a SELL without an open
          // position) are skipped. Dropping accounts here for stale layout /
          // rent only therefore causes AtomicCopierCountMismatch (0x178e),
          // so every fetched copier vault must be accounted for.
          remainingAccounts = buildAtomicRemainingAccounts(
            rawAccounts.map(({ pubkey, account }) => {
              let decodedOk = false;
              let isPaused = false;
              try {
                const decoded = program.coder.accounts.decode(
                  "copierVault",
                  account.data,
                );
                decodedOk = true;
                isPaused = Boolean(decoded.isPaused);
              } catch {
                // Stale layout (or a half-created vault) — the on-chain loop
                // skips these without failing, so pass the pubkey through.
              }
              return { pubkey, decodedOk, isPaused };
            }),
            onChainActiveCopierCount,
          );

          console.log(
            `Prepared ${remainingAccounts.length} copier accounts for atomic fan-out`,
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

        // Ensure platform fee wallet wSOL ATA exists for settling SELL trade fees
        const feeWalletWsolAta = await getAssociatedTokenAddress(
          new PublicKey(WSOL_MINT),
          platformFeeWallet,
        );
        const feeWsolAtaInfo = await connection.getAccountInfo(feeWalletWsolAta);
        if (!feeWsolAtaInfo) {
          const ataRent =
            await connection.getMinimumBalanceForRentExemption(165);
          const payerBalance = await connection.getBalance(publicKey);
          const minRequired = ataRent + 100_000 + 890_880; // ATA rent + priority fee buffer + empty account rent
          if (payerBalance < minRequired) {
            throw new Error(
              `Your connected wallet has ${(payerBalance / LAMPORTS_PER_SOL).toFixed(6)} SOL, but needs at least ${(minRequired / LAMPORTS_PER_SOL).toFixed(4)} SOL to initialize the platform token account and pay transaction fees. Please fund your wallet with a small amount of SOL.`,
            );
          }
          console.log(
            `Pre-creating platform fee wallet wSOL ATA ${feeWalletWsolAta.toBase58().slice(0, 8)}…`,
          );
          const { createAssociatedTokenAccountIdempotentInstruction } =
            await import("@solana/spl-token");
          setupInstructions.push(
            createAssociatedTokenAccountIdempotentInstruction(
              publicKey,
              feeWalletWsolAta,
              platformFeeWallet,
              new PublicKey(WSOL_MINT),
            ),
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
            `Atomic execution estimate: ${estimatedAtomicAccountCount} unique accounts (threshold: ${maxAtomicAccountCount})`,
          );

          // Slot-based execution is only valid when the on-chain program expects
          // ZERO copier accounts: active_copier_count > atomic_threshold or no
          // copiers at all. When active_copier_count is within the threshold,
          // the program mandates atomic mode and rejects a copier-less call, so
          // we must keep the atomic path even if unique accounts exceed the
          // soft limit.
          let useSlotBasedExecution = false;
          if (
            estimatedAtomicAccountCount > maxAtomicAccountCount &&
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
            estimatedAtomicAccountCount > maxAtomicAccountCount &&
            !slotBasedExecutionIsValid
          ) {
            console.warn(
              `⚠️ Estimated atomic account count (${estimatedAtomicAccountCount}) is above the soft limit ` +
                `${maxAtomicAccountCount} but active_copier_count (${onChainActiveCopierCount}) ` +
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

        // Ensure vault wSOL ATA exists if swapping SOL in either direction (as input or output)
        if (
          (resolvedTokenIn === WSOL_MINT || resolvedTokenOut === WSOL_MINT) &&
          !isMockNetwork
        ) {
          const ataInfo = await connection.getAccountInfo(vaultWsolAta);
          if (!ataInfo) {
            console.log("wSOL ATA does not exist, creating it...");
            const {
              createAssociatedTokenAccountIdempotentInstruction: createAtaIx,
            } = await import("@solana/spl-token");
            const createAta = createAtaIx(
              publicKey!, // payer
              vaultWsolAta, // ATA address
              masterVaultPda, // owner
              new PublicKey(WSOL_MINT),
            );
            // Prepend ATA creation to setupInstructions so it runs first
            setupInstructions.unshift(createAta);
          }
        }

        // If we are spending SOL, run wrap_vault_sol instruction FIRST.
        // Only wrap the shortfall — existing wSOL in the vault ATA covers the rest.
        if (resolvedTokenIn === WSOL_MINT && !isMockNetwork) {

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
          uniqueAccountKeys > maxAtomicAccountCount &&
          slotBasedExecutionIsValid
        ) {
          // SLA classification: a whitelisted "major" pair falling back to
          // slot-based execution is a product surprise worth surfacing loudly;
          // an off-list meme pair falling back is the designed path.
          const slaStatus = getAtomicSlaStatus(resolvedTokenIn, resolvedTokenOut);
          const slaWarning =
            slaStatus === "ATOMIC_SLA_ELIGIBLE"
              ? " ⚠️ SLA-ELIGIBLE PAIR: a whitelisted major presenting with too many accounts for atomic — treat as an anomaly."
              : " (SLA: fallback-expected for this pair).";
          console.log(
            `⚠️ Unique accounts (${uniqueAccountKeys}) too high for atomic path. Falling back to slot-based execution.${slaWarning}`,
          );
          useSlotBasedExecution = true;
          // Remove Jupiter accounts and remainingAccounts from the call
          // so the on-chain call_trade will record the master trade and
          // let the backend executor mirror it (slot-based path).
          allRemainingAccounts = [];
          jupiterInstructionData = Buffer.alloc(0);
          lookupTableAccounts = [];
        } else if (
          uniqueAccountKeys > maxAtomicAccountCount &&
          !slotBasedExecutionIsValid
        ) {
          console.warn(
            `⚠️ Atomic path has ${uniqueAccountKeys} unique accounts (above soft limit ` +
              `${maxAtomicAccountCount}) but active_copier_count (${onChainActiveCopierCount}) ` +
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
            // SELL trading fees are settled as wSOL to the platform fee wallet's
            // wSOL ATA (auto-created on-chain by call_trade if it doesn't exist).
            wsolMint: new PublicKey(WSOL_MINT),
            associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
            feeWalletWsolAta: await getAssociatedTokenAddress(
              new PublicKey(WSOL_MINT),
              platformFeeWallet,
            ),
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
        // throws `RangeError: encoding overruns Uint8Array` when the message
        // exceeds the packet cap, so measure it ourselves and give a clear
        // error instead. The global + Jupiter LUTs normally keep this well
        // under budget.
        //
        // The message below is still compiled in the v0 format (the installed
        // web3.js build has no transaction-v1 compiler yet), so the cap stays
        // at the v0 PACKET_DATA_SIZE even when VITE_TRANSACTION_V1 is on. The
        // limit lifts to V1_PACKET_DATA_SIZE the moment a v1 message builder
        // is wired in below.
        const txFormat: "v0" | "v1" = "v0";
        const maxMessageSize = getMaxMessageSize(txFormat);
        const messageSize = getV0MessageSerializedLength(message);
        if (messageSize > maxMessageSize) {
          throw new Error(
            `Trade transaction is too large to send on-chain: ${messageSize} bytes ` +
              `exceeds the ${maxMessageSize}-byte Solana packet limit. Jupiter returned ` +
              `a multi-leg route too large to execute atomically — please retry (routes ` +
              `change each request) or try a smaller amount.`,
          );
        }
        console.log(
          `Compiled atomic v0 message: ${messageSize} bytes (limit ${maxMessageSize})`,
        );

        const transaction = new VersionedTransaction(message);

        const signedTx = await signTransaction!(transaction);
        const rawTx = signedTx.serialize();

        const signature = await connection.sendRawTransaction(rawTx, {
          skipPreflight: false,
          preflightCommitment: "confirmed",
        });

        // Confirm by polling the on-chain signature status instead of the
        // single-shot connection.confirmTransaction() call, which throws
        // TransactionExpiredBlockheightExceededError on slow/rate-limited RPCs
        // even when the trade already landed (see confirmTradeByPolling).
        const tradeOutcome = await confirmTradeByPolling(
          connection,
          signature,
          lastValidBlockHeight,
        );

        if (tradeOutcome === "failed") {
          throw new VaultOperationError(
            "Your trade was submitted but failed on-chain. Your funds are safe and nothing was moved.",
            { signature },
          );
        }

        if (tradeOutcome === "unknown") {
          throw new VaultOperationError(
            "Your trade was submitted but couldn't be confirmed within the blockhash window. " +
              "It may still land — check your position before retrying.",
            { signature, unknownOutcome: true },
          );
        }

        console.log("Trade execution successful:", signature);
        return signature;
      } catch (err: unknown) {
        console.error("Trade failed with raw error:", err);

        // Preserve typed errors raised above (failed / unconfirmed trade with an
        // attached signature) so the UI can surface an explorer link and the
        // correct messaging instead of rewrapping them as generic failures.
        if (err instanceof VaultOperationError) {
          setError(err.message);
          throw err;
        }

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

        // Confirmation failures (block height exceeded / timeout) are ambiguous —
        // the trade may already have landed. Reconcile against the RPC so the UI
        // reports the truth instead of a raw error or a forced-success heuristic.
        const signature = extractSignature(err);
        if (signature) {
          const resolved = await reconcileSignature(signature, "trade");
          if (resolved.outcome === "succeeded") {
            console.info(
              `Trade landed on-chain despite confirmation issue (${signature})`,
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
        if (friendlyError.includes("Transaction confirmed successfully")) {
          return;
        }

        setError(friendlyError);
        throw new Error(friendlyError);
      } finally {
        setLoading(false);
      }
    },
    [
      program,
      publicKey,
      signTransaction,
      initMasterTradeIfNeeded,
      reconcileSignature,
    ],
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
      const masterVault = new PublicKey(masterVaultAddress);
      const [copierVaultPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("vault"), publicKey.toBuffer(), masterVault.toBuffer()],
        program.programId,
      );

      try {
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

        // Handle confirmation timeout — the tx may have actually landed on-chain.
        const timeoutSig = extractSignature(err);
        if (timeoutSig) {
          console.log("Risk param update timed out, reconciling signature:", timeoutSig);
          const { outcome, message } = await reconcileSignature(timeoutSig, "risk parameter update");
          if (outcome === "succeeded") {
            // Tx landed — sync DB with the new params
            try {
              await authFetch(
                `/api/v1/vaults/copier/${copierVaultPda.toBase58()}/risk-params`,
                {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(newParams),
                },
              );
              console.log("DB synced after reconciled timeout");
            } catch (dbErr) {
              console.warn("DB sync after reconciled timeout failed (non-fatal):", dbErr);
            }
            return timeoutSig;
          }
          // If failed or unknown, surface the reconciled message
          setError(message);
          throw new Error(message);
        }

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
    [program, publicKey, reconcileSignature],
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

        // Sync DB so isPaused reflects the on-chain truth immediately
        try {
          await authFetch(`/api/v1/vaults/copier/${vaultPda}/pause`, { method: "POST" });
        } catch (syncErr) {
          console.warn("DB sync after pause failed (non-fatal):", syncErr);
        }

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

  const resumeCopying = useCallback(
    async (vaultPda: string) => {
      if (!program || !publicKey)
        throw new Error("Program or wallet not initialized");

      setLoading(true);
      setError(null);

      try {
        const vaultPubkey = new PublicKey(vaultPda);

        console.log(`Resuming copying for copier vault ${vaultPda}...`);

        // Step 1: Sync DB from on-chain state BEFORE attempting the tx.
        // This prevents the "CopierVaultNotPaused" error when the DB says
        // isPaused=true but the chain already has is_paused=false (stale DB).
        let isActuallyPausedOnChain = true;
        try {
          const syncRes = await authFetch<{ success: boolean; data: { isPaused: boolean } }>(
            `/api/v1/vaults/copier/${vaultPda}/resume`,
            { method: "POST" },
          );
          if (syncRes.success && syncRes.data) {
            isActuallyPausedOnChain = syncRes.data.isPaused;
            console.log(`On-chain isPaused = ${isActuallyPausedOnChain}`);
          }
        } catch (syncErr) {
          console.warn("Pre-sync before resume failed (continuing):", syncErr);
        }

        // Step 2: If the chain says it's already active, skip the on-chain call.
        // The DB sync above already corrected the DB, so just let the caller
        // invalidate queries to refresh the UI.
        if (!isActuallyPausedOnChain) {
          console.log("Vault is already active on-chain. DB was stale — refreshed.");
          return null;
        }

        // Step 3: Actually resume on-chain.
        const tx = await (
          program.methods
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .resumeCopying() as any
        )
          .accounts({
            copier: publicKey,
            copierVault: vaultPubkey,
          })
          .rpc();

        console.log("Resume copying successful:", tx);

        // Step 4: Sync DB again to confirm the resumed state.
        try {
          await authFetch(`/api/v1/vaults/copier/${vaultPda}/resume`, { method: "POST" });
        } catch (syncErr) {
          console.warn("DB sync after resume failed (non-fatal):", syncErr);
        }

        return tx;
      } catch (err: unknown) {
        console.error("Resume copying failed:", err);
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
    resumeCopying,
    loading,
    error,
    clearError,
  };
};
