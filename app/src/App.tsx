import { useMemo, useState, useEffect, useCallback } from 'react';
import { PublicKey, SystemProgram } from '@solana/web3.js';
import { Program, AnchorProvider, BN } from '@coral-xyz/anchor';
import {
  ConnectionProvider,
  WalletProvider,
  useAnchorWallet,
  useConnection,
} from '@solana/wallet-adapter-react';
import {
  WalletModalProvider,
  WalletMultiButton,
} from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-wallets';
import idlJson from './idl/zephyr.json';
import type { Zephyr } from './idl/zephyr';

import '@solana/wallet-adapter-react-ui/styles.css';
import './App.css';

const PROGRAM_ID = new PublicKey(idlJson.address);

function Dashboard() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const [vault, setVault] = useState<any>(null);
  const [config, setConfig] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [, setError] = useState<string | null>(null);
  
  // Form States
  const [oraclePrice, setOraclePrice] = useState("11.00");
  const [depositAmount, setDepositAmount] = useState("1.0");
  const [successFee, setSuccessFee] = useState("500"); // 5%
  const [volumeFee, setVolumeFee] = useState("100"); // 1%
  const [triggerBps, setTriggerBps] = useState("1000"); // 10%
  const [sellBps, setSellBps] = useState("5000"); // 50%

  const provider = useMemo(() => {
    if (!wallet) return null;
    return new AnchorProvider(connection, wallet, {
      preflightCommitment: 'confirmed',
    });
  }, [connection, wallet]);

  const program = useMemo(() => {
    if (!provider) return null;
    return new Program(idlJson as any, provider) as Program<Zephyr>;
  }, [provider]);

  const fetchState = useCallback(async () => {
    if (!program || !wallet) return;
    setLoading(true);
    try {
      // 1. Fetch Global Config
      const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);
      try {
        const configAcc = await program.account.config.fetch(configPda);
        setConfig({ pda: configPda, ...configAcc });
      } catch {
        setConfig(null); // Not initialized yet
      }

      // 2. Fetch Master Vault
      const [vaultPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("master_vault"), wallet.publicKey.toBuffer()],
        PROGRAM_ID
      );
      try {
        const vaultAcc = await program.account.masterExecutionVault.fetch(vaultPda);
        setVault({ pda: vaultPda, ...vaultAcc });
        setError(null);
      } catch {
        setVault(null);
      }
    } catch (err: any) {
      console.error("Fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, [program, wallet]);

  useEffect(() => { fetchState(); }, [fetchState]);

  const handleInitConfig = async () => {
    if (!program || !wallet) return;
    setLoading(true);
    try {
      const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], PROGRAM_ID);
      await program.methods
        .initializeConfig(
          2000, // platform_fee_bps
          8000, // trader_fee_bps
          5000, // max_success_fee_bps
          1000, // max_volume_fee_bps
          wallet.publicKey, // temp fee wallet
          wallet.publicKey, // admin
          25, // atomic_threshold
          4,  // slot_grace_window
          1   // protocol_version
        )
        .accountsPartial({
          authority: wallet.publicKey,
          config: configPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      alert("Global Config Initialized!");
      await fetchState();
    } catch (err: any) { alert(`Error: ${err.message}`); }
    finally { setLoading(false); }
  };

  const handleCreateVault = async () => {
    if (!program || !wallet || !config) return;
    setLoading(true);
    try {
      const [vaultPda] = PublicKey.findProgramAddressSync(
        [Buffer.from("master_vault"), wallet.publicKey.toBuffer()],
        PROGRAM_ID
      );
      await program.methods
        .initializeMasterVault(
          parseInt(successFee),
          parseInt(volumeFee),
          parseInt(triggerBps),
          parseInt(sellBps)
        )
        .accountsPartial({
          master: wallet.publicKey,
          masterVault: vaultPda,
          config: config.pda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      alert("Master Vault Created!");
      await fetchState();
    } catch (err: any) { alert(`Error: ${err.message}`); }
    finally { setLoading(false); }
  };

  const handleTriggerProfitTake = async () => {
    if (!program || !vault || !wallet) return;
    setLoading(true);
    try {
      const priceBN = new BN(parseFloat(oraclePrice) * 1_000_000);
      await program.methods
        .triggerProfitTake(priceBN)
        .accountsPartial({
          executor: wallet.publicKey,
          masterVault: vault.pda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      alert("Profit-take triggered!");
      await fetchState();
    } catch (err: any) { alert(`Error: ${err.message}`); }
    finally { setLoading(false); }
  };

  const handleDeposit = async () => {
    if (!program || !vault || !wallet) return;
    setLoading(true);
    try {
      const amountBN = new BN(parseFloat(depositAmount) * 1e9);
      await program.methods
        .deposit(amountBN)
        .accountsPartial({
          copier: wallet.publicKey, // In master context, copier is just the signer
          vault: vault.pda,
          config: config.pda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
      alert("Deposit Successful!");
      await fetchState();
    } catch (err: any) { alert(`Error: ${err.message}`); }
    finally { setLoading(false); }
  };

  if (!wallet) {
    return (
      <div className="connect-prompt">
        <h1>Zephyr Protocol</h1>
        <p>Your on-chain copy-trading powerhouse.</p>
        <WalletMultiButton />
      </div>
    );
  }

  return (
    <div className="dashboard">
      <header>
        <h1>Zephyr Master Panel</h1>
        <WalletMultiButton />
      </header>

      {!config && (
        <div className="setup-banner">
          <p>⚠️ Program is not initialized. Setup the global configuration first.</p>
          <button onClick={handleInitConfig} disabled={loading}>Initialize Protocol</button>
        </div>
      )}

      <div className="main-content">
        {!vault ? (
          <section className="setup-section">
            <h2>Create Your Master Vault</h2>
            <div className="form-card">
              <div className="input-row">
                <div className="field">
                  <label>Success Fee (bps)</label>
                  <input type="number" value={successFee} onChange={e => setSuccessFee(e.target.value)} />
                </div>
                <div className="field">
                  <label>Volume Fee (bps)</label>
                  <input type="number" value={volumeFee} onChange={e => setVolumeFee(e.target.value)} />
                </div>
              </div>
              <div className="input-row">
                <div className="field">
                  <label>Profit Trigger (bps)</label>
                  <input type="number" value={triggerBps} onChange={e => setTriggerBps(e.target.value)} />
                </div>
                <div className="field">
                  <label>Sell Amount (bps)</label>
                  <input type="number" value={sellBps} onChange={e => setSellBps(e.target.value)} />
                </div>
              </div>
              <button className="primary-btn" onClick={handleCreateVault} disabled={loading || !config}>
                Create Vault
              </button>
            </div>
          </section>
        ) : (
          <>
            <section className="stats-grid">
              <div className="stat-card">
                <h3>Vault Status</h3>
                <p className={vault.isPaused ? 'status-paused' : 'status-active'}>
                  {vault.isPaused ? 'PAUSED' : 'ACTIVE'}
                </p>
              </div>
              <div className="stat-card">
                <h3>Total Deposits</h3>
                <p>{(vault.totalDeposits.toNumber() / 1e9).toFixed(2)} SOL</p>
              </div>
              <div className="stat-card">
                <h3>Profit</h3>
                <p>${(vault.totalRealizedProfit.toNumber() / 1e6).toFixed(2)}</p>
              </div>
            </section>

            <section className="position-section">
              <div className="card-header">
                <h2>Vault Funding</h2>
              </div>
              <div className="form-card">
                <div className="action-area" style={{ borderTop: 'none', paddingTop: 0 }}>
                  <div className="input-group">
                    <label>Amount to Deposit (SOL)</label>
                    <input type="number" value={depositAmount} onChange={e => setDepositAmount(e.target.value)} step="0.1" />
                  </div>
                  <button className="trigger-btn" style={{ backgroundColor: 'var(--success)', color: 'white' }} onClick={handleDeposit} disabled={loading}>
                    Deposit SOL
                  </button>
                </div>
              </div>
            </section>

            <section className="position-section">
              <div className="card-header">
                <h2>Active Position</h2>
                <span className="badge">ID #{vault.currentPosition.positionId.toString()}</span>
              </div>
              <div className="position-card">
                <div className="pos-info">
                  <div><label>Size</label><span>{vault.currentPosition.size.toString()} units</span></div>
                  <div><label>Entry</label><span>${(vault.currentPosition.entryPrice.toNumber() / 1e6).toFixed(2)}</span></div>
                  <div><label>Profit Taken</label><span className={vault.currentPosition.profitTaken ? 'val-true' : 'val-false'}>{vault.currentPosition.profitTaken ? 'Yes' : 'No'}</span></div>
                </div>

                <div className="action-area">
                  <div className="input-group">
                    <label>Simulate Oracle Price ($)</label>
                    <input type="number" value={oraclePrice} onChange={(e) => setOraclePrice(e.target.value)} step="0.01" />
                  </div>
                  <button className="trigger-btn" onClick={handleTriggerProfitTake} disabled={loading || vault.currentPosition.profitTaken || vault.currentPosition.size.isZero()}>
                    Trigger Profit-Take
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        <div className="footer-actions">
          <button className="refresh-btn" onClick={fetchState} disabled={loading}>Refresh</button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const endpoint = "http://127.0.0.1:8899"; 
  const wallets = useMemo(() => [new PhantomWalletAdapter()], []);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <Dashboard />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

export default App;
