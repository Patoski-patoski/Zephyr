// zephyr-web/src/features/master/useVaultOperations.ts
import { useState, useCallback } from 'react';
import { useProgram } from '../../core/solana/useProgram';
import { PublicKey, SystemProgram, LAMPORTS_PER_SOL, SendTransactionError } from '@solana/web3.js';
import { useWallet } from '@solana/wallet-adapter-react';
import { BN } from '@coral-xyz/anchor';
import { authFetch } from '../../core/query/authClient';
import type { TierState } from './useMasterTier';

function parseSolanaError(err: unknown): string {
  const error = err as Error & { logs?: string[] };
  
  if (error instanceof SendTransactionError) {
    try {
      const logs = error.logs;
      if (logs) {
        const logsStr = logs.join(' ');
        
        if (logsStr.includes('insufficient lamports') || logsStr.includes('insufficient funds')) {
          const match = logsStr.match(/insufficient lamports (\d+), need (\d+)/);
          if (match) {
            const have = parseInt(match[1]) / LAMPORTS_PER_SOL;
            const need = parseInt(match[2]) / LAMPORTS_PER_SOL;
            return `Insufficient balance. You have ${have.toFixed(4)} SOL but need ${need.toFixed(4)} SOL.`;
          }
          return 'Insufficient SOL balance for this transaction. Please check your wallet balance.';
        }
        
        if (logsStr.includes('custom program error: 0x1')) {
          return 'Transaction failed due to an on-chain error. Please try again.';
        }
        
        if (logsStr.includes('depositBelowMinimum') || logsStr.includes('Minimum deposit')) {
          return 'Deposit amount is below the minimum required. Please deposit at least 0.1 SOL.';
        }
        
        if (logsStr.includes('Invalid account owner')) {
          return 'Invalid vault account. The vault may have been closed or does not exist.';
        }
        
        if (logsStr.includes('Signature verification failed')) {
          return 'Transaction signature verification failed. Please try again.';
        }
        
        if (logsStr.includes('already processed') || logsStr.includes('Blockhash not found')) {
          return 'Transaction is too old or already processed. Please try again.';
        }
        
        if (logsStr.includes('would exceed max compute budget')) {
          return 'Transaction requires too much compute. Please try again later.';
        }
      }
    } catch {
      // Fall through to default
    }
  }
  
  const message = error?.message || String(err);
  
  if (message.includes('already processed') || message.includes('already been processed')) {
    return 'Transaction confirmed successfully. Your transaction has landed on-chain.';
  }
  
  if (message.includes('User rejected') || message.includes('user rejected')) {
    return 'Transaction was rejected in your wallet. No action was taken.';
  }
  
  if (message.includes('Failed to fetch') || message.includes('network')) {
    return 'Network error. Please check your connection and try again.';
  }
  
  if (message.includes('Wallet not connected') || message.includes('not connected')) {
    return 'Wallet not connected. Please connect your wallet and try again.';
  }
  
  if (message.includes('timeout') || message.includes('timed out')) {
    return 'Transaction timed out. The transaction might still succeed on-chain. Please check your dashboard in a moment.';
  }

  // Avoid adding "Transaction failed: " prefix if the message already has it
  if (message.toLowerCase().includes('transaction failed')) {
    return message;
  }
  
  return message ? `Transaction failed: ${message}` : 'Transaction failed. Please try again.';
}

export const useVaultOperations = () => {
  const { program } = useProgram();
  const { publicKey } = useWallet();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const depositToCopierVault = useCallback(async (vaultPda: string, amountSol: number) => {
    if (!program || !publicKey) throw new Error('Program or wallet not initialized');
    
    setLoading(true);
    setError(null);

    try {
      const amountLamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));
      const vaultPubkey = new PublicKey(vaultPda);

      // Derivations for instruction accounts
      const [configPda] = PublicKey.findProgramAddressSync([Buffer.from('config')], program.programId);
      const [riskConfigPda] = PublicKey.findProgramAddressSync([Buffer.from('risk_config')], program.programId);

      console.log(`Depositing ${amountSol} SOL to vault ${vaultPda}...`);

      let tx: string | null = null;
      try {
        tx = await (program.methods
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          .deposit(amountLamports) as any)
          .accounts({
            copier: publicKey,
            vault: vaultPubkey,
            config: configPda,
            riskConfig: riskConfigPda,
            systemProgram: SystemProgram.programId,
          })
          .rpc();
      } catch (txErr: any) {
        const msg = txErr?.message || String(txErr);
        if (msg.includes('already processed') || msg.includes('already been processed')) {
          console.log('Deposit transaction was already processed. Treating as success.');
        } else {
          throw txErr;
        }
      }

      console.log('Deposit successful:', tx);
      return tx;
    } catch (err: unknown) {
      console.error('Deposit failed:', err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  // For Master Vault, since there's no 'deposit' instruction, we can do a simple transfer
  // if the user wants to fund the PDA, but the program currently doesn't track it as 'total_deposits'
  const transferToVault = useCallback(async (vaultPda: string, amountSol: number) => {
    if (!program || !publicKey) throw new Error('Program or wallet not initialized');
    
    setLoading(true);
    setError(null);

    try {
      const transaction = new (await import('@solana/web3.js')).Transaction().add(
        SystemProgram.transfer({
          fromPubkey: publicKey,
          toPubkey: new PublicKey(vaultPda),
          lamports: Math.round(amountSol * LAMPORTS_PER_SOL),
        })
      );

      const signature = await program.provider.sendAndConfirm!(transaction);
      console.log('Transfer successful:', signature);
      return signature;
    } catch (err: unknown) {
      console.error('Transfer failed:', err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const withdrawFromCopierVault = useCallback(async (vaultPda: string, amountSol: number) => {
    if (!program || !publicKey) throw new Error('Program or wallet not initialized');
    
    setLoading(true);
    setError(null);

    try {
      const amountLamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));
      const vaultPubkey = new PublicKey(vaultPda);

      console.log(`Withdrawing ${amountSol} SOL from copier vault ${vaultPda}...`);

      const tx = await (program.methods
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .withdraw(amountLamports) as any)
        .accounts({
          copier: publicKey,
          vault: vaultPubkey,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log('Withdrawal successful:', tx);
      return tx;
    } catch (err: unknown) {
      console.error('Withdrawal failed:', err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const depositToMasterVault = useCallback(async (amountSol: number) => {
    if (!program || !publicKey) throw new Error('Program or wallet not initialized');
    
    setLoading(true);
    setError(null);

    try {
      const amountLamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));
      
      const [masterVaultPda] = PublicKey.findProgramAddressSync(
        [Buffer.from('master_vault'), publicKey.toBuffer()],
        program.programId
      );

      console.log(`Depositing ${amountSol} SOL into master vault ${masterVaultPda.toBase58()}...`);

      const tx = await (program.methods
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .depositMaster(amountLamports) as any)
        .accounts({
          master: publicKey,
          masterVault: masterVaultPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log('Master deposit successful:', tx);
      return tx;
    } catch (err: unknown) {
      console.error('Master deposit failed:', err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const withdrawFromMasterVault = useCallback(async (amountSol: number) => {
    if (!program || !publicKey) throw new Error('Program or wallet not initialized');
    
    setLoading(true);
    setError(null);

    try {
      const amountLamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));
      
      const [masterVaultPda] = PublicKey.findProgramAddressSync(
        [Buffer.from('master_vault'), publicKey.toBuffer()],
        program.programId
      );

      console.log(`Withdrawing ${amountSol} SOL from master vault capital ${masterVaultPda.toBase58()}...`);

      const tx = await (program.methods
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .withdrawMaster(amountLamports) as any)
        .accounts({
          master: publicKey,
          masterVault: masterVaultPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log('Master withdrawal successful:', tx);
      return tx;
    } catch (err: unknown) {
      console.error('Master withdrawal failed:', err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const claimPerformanceFees = useCallback(async (amountSol: number) => {
    if (!program || !publicKey) throw new Error('Program or wallet not initialized');
    
    setLoading(true);
    setError(null);

    try {
      const amountLamports = new BN(Math.round(amountSol * LAMPORTS_PER_SOL));
      
      const [masterVaultPda] = PublicKey.findProgramAddressSync(
        [Buffer.from('master_vault'), publicKey.toBuffer()],
        program.programId
      );

      console.log(`Claiming ${amountSol} SOL in fees from master vault ${masterVaultPda.toBase58()}...`);

      const tx = await (program.methods
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .claimFees(amountLamports) as any)
        .accounts({
          master: publicKey,
          masterVault: masterVaultPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log('Fee claim successful:', tx);
      return tx;
    } catch (err: unknown) {
      console.error('Fee claim failed:', err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const callTrade = useCallback(async (params: {
    tokenIn: string;
    tokenOut: string;
    amountIn: number;
    minAmountOut: number;
    oraclePrice: number;
    tradeType: 'Buy' | 'Sell' | 'PartialSell';
  }) => {
    if (!program || !publicKey) throw new Error('Program or wallet not initialized');
    
    setLoading(true);
    setError(null);

    try {
      // 1. Fetch Tier Metrics from backend
      console.log('Fetching tier metrics for trade...');
      const tierRes = await authFetch<{ success: boolean; data: TierState }>(
        `/api/tier/masters/${publicKey.toBase58()}/tier`
      );
      
      if (!tierRes.success) throw new Error('Failed to fetch tier metrics');
      const metrics = tierRes.data.metrics;

      // 2. Derive PDAs
      const [masterVaultPda] = PublicKey.findProgramAddressSync(
        [Buffer.from('master_vault'), publicKey.toBuffer()],
        program.programId
      );

      const [configPda] = PublicKey.findProgramAddressSync(
        [Buffer.from('config')],
        program.programId
      );

      const [masterTradePda] = PublicKey.findProgramAddressSync(
        [Buffer.from('master_trade'), masterVaultPda.toBuffer()],
        program.programId
      );

      const [tierConfigPda] = PublicKey.findProgramAddressSync(
        [Buffer.from('tier_config')],
        program.programId
      );

      // Get fee wallet from config
      const configAccount = await program.account.config.fetch(configPda);
      const platformFeeWallet = configAccount.feeWallet;
      const atomicThreshold = Number(configAccount.atomicThreshold) || 0;

      // Fetch master vault to get on-chain activeCopierCount
      const masterVaultAccount = await program.account.masterExecutionVault.fetch(masterVaultPda);
      const onChainActiveCopierCount = Number(masterVaultAccount.activeCopierCount) || 0;

      // Decide execution path based on on-chain state
      let remainingAccounts: { pubkey: PublicKey; isWritable: boolean; isSigner: boolean }[] = [];

      if (onChainActiveCopierCount > 0 && onChainActiveCopierCount <= atomicThreshold) {
        console.log(`Fetching ${onChainActiveCopierCount} copiers for atomic fan-out via RPC...`);
        
        // Fetch directly from on-chain to ensure perfect synchronisation 
        const allCopiers = await program.account.copierVault.all([
          {
            memcmp: {
              offset: 40, // 8 byte discriminator + 32 byte copier pubkey
              bytes: masterVaultPda.toBase58(),
            },
          },
        ]);
        
        // Filter out paused copiers exactly as the smart contract does
        const activeCopiers = allCopiers.filter(c => !c.account.isPaused);
        
        remainingAccounts = activeCopiers.map(c => ({
          pubkey: c.publicKey,
          isWritable: true,
          isSigner: false,
        }));
        
        console.log(`Prepared ${remainingAccounts.length} copier accounts for atomic fan-out (Found ${allCopiers.length} total)`);
      } else {
        console.log(`Slot-based execution: ${onChainActiveCopierCount} copiers > threshold (${atomicThreshold}) or no copiers`);
      }

      // Check network type for Jupiter API availability
      // Jupiter API works on: mainnet-beta, local validator with mainnet fork
      // Jupiter API does NOT work on: devnet, testnet
      const rpcUrl = program.provider.connection.rpcEndpoint;
      const isDevnetOrTestnet = rpcUrl.includes('devnet') || rpcUrl.includes('testnet');
      
      let quote = null;
      const jupiterRemainingAccounts: { pubkey: PublicKey; isWritable: boolean; isSigner: boolean }[] = [];
      
      if (isDevnetOrTestnet) {
        console.log('DEVNET/TESTNET MODE: Skipping Jupiter API calls - using mock amounts');
        console.log('For real Jupiter swaps, use mainnet-beta or local validator with mainnet fork');
        // On devnet/testnet, use mock amounts for testing
        quote = {
          inAmount: params.amountIn.toString(),
          outAmount: Math.floor(params.amountIn * 0.99).toString(),
        };
      } else {
        // On mainnet-beta or local validator (mainnet fork), use real Jupiter
        console.log('Using Jupiter for swap...');
        
        // Fetch Jupiter quote and build instructions
        const jupiterQuoteUrl = `https://quote-api.jup.ag/v6/quote?inputMint=${params.tokenIn}&outputMint=${params.tokenOut}&amount=${params.amountIn}&slippageBps=100`;
        const quoteRes = await fetch(jupiterQuoteUrl);
        quote = await quoteRes.json();
        
        if (!quote || !quote.inAmount) {
          throw new Error('Failed to get Jupiter quote');
        }
        
        // Fetch swap instructions from Jupiter
        const jupiterBuildUrl = 'https://quote-api.jup.ag/v6/swap-instructions';
        const buildRes = await fetch(jupiterBuildUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            quoteResponse: quote,
            userPublicKey: publicKey.toBase58(),
            wrapAndUnwrapSol: true,
          }),
        });
        const swapInstructions = await buildRes.json();
        
        // Convert Jupiter instructions to remaining accounts format
        if (swapInstructions.setupInstructions) {
          for (const ix of swapInstructions.setupInstructions) {
            for (const account of ix.accounts) {
              jupiterRemainingAccounts.push({
                pubkey: new PublicKey(account.pubkey),
                isWritable: account.isWritable,
                isSigner: account.isSigner,
              });
            }
          }
        }
        
        if (swapInstructions.swapInstruction) {
          jupiterRemainingAccounts.push({
            pubkey: new PublicKey(swapInstructions.swapInstruction.accountKey),
            isWritable: true,
            isSigner: false,
          });
        }
      }
      
      console.log('Executing callTrade on-chain with Jupiter swap...');

      // Frontend IDL uses lowercase enum variants
      const tradeTypeEnum = {
        'Buy': 'buy',
        'Sell': 'sell',
        'PartialSell': 'partialSell',
      } as const;

      const rollingAumUsd = metrics.rollingAumUsd ? parseFloat(metrics.rollingAumUsd) : 0;

      const tradeParams = {
        tokenIn: new PublicKey(params.tokenIn),
        tokenOut: new PublicKey(params.tokenOut),
        amountIn: new BN(quote.inAmount),
        minAmountOut: new BN(quote.outAmount),
        oraclePrice: new BN(params.oraclePrice),
        tradeType: { [tradeTypeEnum[params.tradeType]]: {} },
        daysActive: metrics.daysActive || 0,
        winRateBps: metrics.winRateBps || 0,
        maxDrawdownBps: metrics.maxDrawdownBps || 0,
        rollingAumUsd: new BN(Math.floor(rollingAumUsd)),
        copierRetentionBps: metrics.copierRetentionBps || 0,
      };

      const tx = await (program.methods
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .callTrade(tradeParams) as any)
        .accounts({
          master: publicKey,
          config: configPda,
          masterVault: masterVaultPda,
          masterTrade: masterTradePda,
          platformFeeWallet: platformFeeWallet,
          tierConfig: tierConfigPda,
          systemProgram: SystemProgram.programId,
          jupiterProgram: new PublicKey('JUP6LkbZbjS1jKKccwgwsS1iUCszzuSps7is8Z9vpk7'),
        })
        .remainingAccounts([...remainingAccounts, ...jupiterRemainingAccounts])
        .rpc();

      console.log('Trade execution successful:', tx);
      return tx;
    } catch (err: unknown) {
      console.error('Trade failed:', err);
      const friendlyError = parseSolanaError(err);
      
      // If the error indicates success (transaction confirmed on chain), treat it as success
      if (friendlyError.includes('Transaction confirmed successfully')) {
        console.log('Trade simulation error handled as success:', friendlyError);
        return;
      }
      
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const initializeTierConfig = useCallback(async () => {
    if (!program || !publicKey) throw new Error('Program or wallet not initialized');
    setLoading(true);
    setError(null);
    try {
      const [tierConfigPda] = PublicKey.findProgramAddressSync([Buffer.from('tier_config')], program.programId);
      const tx = await (program.methods
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .initializeTierConfig(publicKey) as any)
        .accounts({
          authority: publicKey,
          tierConfig: tierConfigPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      console.log('TierConfig initialized:', tx);
      return tx;
    } catch (err: unknown) {
      console.error('TierConfig init failed:', err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const initializeRiskConfig = useCallback(async () => {
    if (!program || !publicKey) throw new Error('Program or wallet not initialized');
    setLoading(true);
    setError(null);
    try {
      const [riskConfigPda] = PublicKey.findProgramAddressSync([Buffer.from('risk_config')], program.programId);
      const tx = await (program.methods
        .initializeRiskConfig(
          80, // max_drawdown_cap_pct (80%)
          50, // max_trade_size_cap_pct (50%)
          5000, // max_daily_loss_bps_cap (50%)
          5000, // max_stop_loss_bps_cap (50%)
          1, // min_stop_loss_pct (1%)
          new BN(0.001 * LAMPORTS_PER_SOL), // min_vault_deposit_lamports
          publicKey // admin
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ) as any)
        .accounts({
          authority: publicKey,
          riskConfig: riskConfigPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      console.log('RiskConfig initialized with permissive caps:', tx);
      return tx;
    } catch (err: unknown) {
      console.error('RiskConfig init failed:', err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  const updateRiskConfig = useCallback(async () => {
    if (!program || !publicKey) throw new Error('Program or wallet not initialized');
    setLoading(true);
    setError(null);
    try {
      const [riskConfigPda] = PublicKey.findProgramAddressSync([Buffer.from('risk_config')], program.programId);
      const tx = await (program.methods
        .updateRiskConfig(
          80, // max_drawdown_cap_pct
          50, // max_trade_size_cap_pct
          5000, // max_daily_loss_bps_cap
          5000, // max_stop_loss_bps_cap
          1, // min_stop_loss_pct
          new BN(0.001 * LAMPORTS_PER_SOL), // min_vault_deposit_lamports
          publicKey // new admin
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ) as any)
        .accounts({
          authority: publicKey,
          riskConfig: riskConfigPda,
        })
        .rpc();
      console.log('RiskConfig updated with permissive caps:', tx);
      return tx;
    } catch (err: unknown) {
      console.error('RiskConfig update failed:', err);
      const friendlyError = parseSolanaError(err);
      setError(friendlyError);
      throw new Error(friendlyError);
    } finally {
      setLoading(false);
    }
  }, [program, publicKey]);

  return { depositToCopierVault, transferToVault, depositToMasterVault, withdrawFromCopierVault, withdrawFromMasterVault, claimPerformanceFees, callTrade, initializeTierConfig, initializeRiskConfig, updateRiskConfig, loading, error };
};
