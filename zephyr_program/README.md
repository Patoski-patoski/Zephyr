# zephyr-program
Core Solana anchor smart contracts for Zephyr: Vaults, Fees, Risk, Profit-taking logic, PDA logic, and Master execution vault.

## Quick Start

### 1. Build
```bash
anchor build
```

### 2. Deploy
```bash
anchor deploy
```

### 3. Initialize PDAs
After deployment, initialize the on-chain config accounts:

```bash
export EMERGENCY_ADMIN=<your_emergency_admin_wallet_public_key>
npm run init
```

Or use the helper script:
```bash
export EMERGENCY_ADMIN=<your_emergency_admin_wallet_public_key>
chmod +x scripts/run-init.sh
./scripts/run-init.sh
```

The script auto-reads your cluster, wallet, and program ID from `Anchor.toml` - no other configuration needed.

## Optional Init Parameters
All have sensible defaults:

| Variable | Default | Description |
|----------|---------|-------------|
| `FEE_WALLET` | Deployer wallet | Receives protocol fees |
| `TIMELOCK_SECONDS` | 0 (devnet) / 172800 (mainnet) | Governance timelock |
| `UPGRADE_AUTHORITY` | Deployer wallet | Can upgrade the program |
| `PLATFORM_FEE_BPS` | 5000 (50%) | Max platform fee |
| `TRADER_FEE_BPS` | 5000 (50%) | Max trader fee |

Example with custom fee wallet:
```bash
export EMERGENCY_ADMIN=YourWalletPubkey
export FEE_WALLET=FeeReceiverWalletPubkey
npm run init
```
