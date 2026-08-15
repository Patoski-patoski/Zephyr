import { useState, useCallback } from "react";
import { useProgram } from "../../core/solana/useProgram";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { authFetch } from "../../core/query/authClient";
import { useWallet } from "@solana/wallet-adapter-react";
import type { MasterVaultBackendResponse } from "../../utils/MasterVaultBackendResponse";

export const useMasterVault = () => {
  const { program } = useProgram();
  const { publicKey, sendTransaction } = useWallet();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initializeProgramConfig = useCallback(async () => {
    if (!program || !publicKey) {
      throw new Error("Program or wallet not initialized");
    }

    setLoading(true);
    setError(null);

    try {
      const [configPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("config")],
        program.programId,
      );

      // Check if config already exists
      const configAccountInfo =
        await program.provider.connection.getAccountInfo(configPda);
      if (configAccountInfo) {
        console.log(
          "Program config already exists on-chain:",
          configPda.toString(),
        );
        return null;
      }

      console.log(
        "Initializing program config on-chain...",
        configPda.toString(),
      );

      const tx = await (
        program.methods.initializeConfig(
          500, // platform_fee_bps (5%)
          9500, // trader_fee_bps (95%) - Sum must be 10000
          2000, // max_success_fee_bps (20%)
          100, // max_volume_fee_bps (1%)
          50, // min_volume_fee_bps (0.50%)
          publicKey, // fee_wallet (set to self for now)
          publicKey, // admin (set to self for now)
          25, // atomic_threshold (single-signature fan-out; keep <= CU-estimated capacity)
          50, // slot_grace_window (20 seconds)
          1, // protocol_version
          publicKey, // trusted_executor (set to self for now)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ) as any
      )
        .accounts({
          authority: publicKey,
          config: configPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log("Program configuration successful:", tx);
      return tx;
    } catch (err: unknown) {
      console.error("Error initializing config:", err);
      setError(
        err instanceof Error ? err.message : "An unknown error occurred",
      );
      throw err;
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const createMasterVault = useCallback(async () => {
    if (!program || !publicKey) {
      throw new Error("Program or wallet not initialized");
    }

    setLoading(true);
    setError(null);

    try {
      // 1. Derive PDAs
      const [masterVaultPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("master_vault"), publicKey.toBuffer()],
        program.programId,
      );

      const [configPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("config")],
        program.programId,
      );

      // Ensure program config exists before creating vault
      const configAccountInfo =
        await program.provider.connection.getAccountInfo(configPda);

      if (!configAccountInfo) {
        console.log("Program config not found, initializing first...");
        const configTx = await initializeProgramConfig();
        if (!configTx) {
          throw new Error(
            "Failed to initialize program config. Please try again.",
          );
        }
        console.log("Program config initialized:", configTx);
      }

      let tx: string | null = null;

      // Check if vault already exists on-chain
      const vaultAccountInfo =
        await program.provider.connection.getAccountInfo(masterVaultPda);

      if (vaultAccountInfo) {
        console.log(
          "Master vault already exists on-chain, syncing with backend...",
          masterVaultPda.toString(),
        );
      } else {
        // Pre-flight: ensure wallet has enough SOL to pay rent + tx fees
        const connection = program.provider.connection;
        const walletBalance = await connection.getBalance(publicKey);
        // MasterExecutionVault is roughly 300 bytes; add a 10k lamport fee buffer
        const VAULT_SIZE_ESTIMATE = 300;
        const rentNeeded =
          await connection.getMinimumBalanceForRentExemption(
            VAULT_SIZE_ESTIMATE,
          );
        const TX_FEE_BUFFER = 10_000;
        const minRequired = rentNeeded + TX_FEE_BUFFER;
        if (walletBalance < minRequired) {
          throw new Error(
            `Your wallet needs at least ${(minRequired / 1e9).toFixed(4)} SOL to create a vault ` +
              `(rent + fees), but it only has ${(walletBalance / 1e9).toFixed(4)} SOL. ` +
              `Please fund your wallet and try again.`,
          );
        }

        // 2. Call Solana Program
        // Success fee: 2000 (20%), Volume fee: 50 (0.5%)
        // TP Trigger: 1000 (10%), TP Sell: 1000 (10%) - Minimum values required by program validation
        console.log(
          "Initializing master vault on-chain...",
          masterVaultPda.toString(),
        );

        tx = await (
          program.methods.initializeMasterVault(
            2000, // success_fee_percent
            50, // volume_fee_percent
            1000, // take_profit_trigger_bps (must be > 0)
            1000, // take_profit_sell_bps (must be > 0)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ) as any
        )
          .accounts({
            master: publicKey,
            masterVault: masterVaultPda,
            config: configPda,
            systemProgram: SystemProgram.programId,
          })
          .rpc();

        console.log("Solana transaction successful:", tx);
      }

      // 3. Sync with Backend
      console.log("Syncing vault with backend...");
      const response: MasterVaultBackendResponse = await authFetch(
        "/api/v1/vaults/master_vault",
        {
          method: "POST",
          body: JSON.stringify({ masterWallet: publicKey.toString() }),
        },
      );

      if (!response.success) {
        throw new Error(
          response.message || "Failed to sync vault with backend",
        );
      }

      console.log("Backend sync successful");

      // Pre-create common ATAs (wSOL, USDC) so future trades don't incur rent creation costs
      try {
        const tokensToPrecreate = [
          "So11111111111111111111111111111111111111112", // wSOL
          "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
        ];

        const {
          getAssociatedTokenAddress,
          createAssociatedTokenAccountInstruction,
        } = await import("@solana/spl-token");
        const { Transaction } = await import("@solana/web3.js");

        const setupIxs: import("@solana/web3.js").TransactionInstruction[] = [];
        for (const mint of tokensToPrecreate) {
          const ata = await getAssociatedTokenAddress(
            new PublicKey(mint),
            masterVaultPda,
            true,
          );
          const info = await program.provider.connection.getAccountInfo(ata);
          if (!info) {
            setupIxs.push(
              createAssociatedTokenAccountInstruction(
                publicKey!,
                ata,
                masterVaultPda,
                new PublicKey(mint),
              ),
            );
          }
        }

        if (setupIxs.length > 0 && publicKey && sendTransaction) {
          const txSetup = new Transaction();
          txSetup.add(...setupIxs);
          await sendTransaction(txSetup, program.provider.connection);
          console.log(
            "Pre-created vault ATAs for common tokens",
            masterVaultPda.toString(),
          );
        }
      } catch (err) {
        console.warn("Pre-create ATAs failed (non-fatal)", err);
      }

      return { tx, vault: response?.data, address: response?.data?.vaultPda };
    } catch (err: unknown) {
      console.error("Error creating master vault:", err);
      setError(
        err instanceof Error ? err.message : "An unknown error occurred",
      );
      throw err;
    } finally {
      setLoading(false);
    }
  }, [program, publicKey, sendTransaction, initializeProgramConfig]);

  return { createMasterVault, initializeProgramConfig, loading, error };
};
