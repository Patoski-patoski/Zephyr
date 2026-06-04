# Mainnet Master Vault Migration Runbook

## Context

Master vaults created on the pre-multi-position program version (single
`currentPosition` slot) need to be grown in place to fit the new
`[PositionData; 4]` array. We use Anchor's `realloc` via a new
`migrate_master_vault` on-chain instruction.

This preserves **all** vault state — master_wallet, position_counter,
active_copier_count, all ATAs (wSOL/JUP/USDC/etc.), and token balances.

## Pre-flight checks

1. **Confirm the user is the master** — the script uses
   `authority.json` (the wallet in `Anchor.toml`). For a different
   master, swap that file or pass a custom wallet path.
2. **Vault exists and is owned by this master** — script aborts if the
   PDA doesn't exist. No vault = nothing to migrate.
3. **No active copiers** — recommended (not strictly enforced). The
   program enforces `active_copier_count == 0` only for `close_master_vault`,
   not for `migrate_master_vault`, but a migrated vault while copiers
   are live could expose them to mid-trade state churn.
4. **No open positions** — recommended. If a trade is in-flight when the
   account is grown, the indexer needs to re-fetch the vault state.
5. **Master has ≥ 0.05 SOL** — covers the rent top-up (3 extra
   `PositionData` slots ≈ 0.011 SOL on mainnet, with buffer).

## Steps

```bash
# 1. Set cluster to mainnet in zephyr_program/Anchor.toml
#    (or pass ANCHOR_CLUSTER=mainnet as an env override)

# 2. Build the new program (if not already done)
cd zephyr_program
anchor build
anchor deploy --provider.cluster mainnet

# 3. Run the migration
npx tsx scripts/migrate-master-vault.ts
```

The script will:
- Derive the vault PDA
- Print current vault size + master balance (pre-flight)
- Call `migrate_master_vault`
- Print new vault size + Solscan link

## After migration

- The existing 1-slot position (if any) becomes `activePositions[0]`.
- Slots 1, 2, 3 are zeroed and immediately available for new assets.
- The indexer will pick up the new size on the next event; the
  multi-position schema (`activePositions: PositionData[]`) is already
  live in the backend and frontend.

## Rollback

There is no rollback — the realloc is permanent. If something went
wrong, contact the protocol admin; emergency cleanup is available via
`emergency_cleanup` + `setup-protocol.ts` if a full state reset is
needed (this would close and recreate the config PDAs only, not your
master vault).

## Idempotency

Re-running the script on an already-migrated vault is safe — it
detects the current size matches the target and emits a no-op event
without reallocating.

---

## Token Recovery (stranded SPL tokens)

If a master has tokens stranded in their vault's token accounts (e.g.
from before the multi-position migration, or from positions that were
manually closed off-protocol), the protocol's normal SELL instruction
cannot help — it requires an open on-chain position. The new
`recover_vault_tokens` instruction sweeps whatever SPL balance is
sitting in each vault ATA back to the master's personal ATA, then
closes the (now-empty) vault ATA to recover rent.

### What it does

For each mint in the provided list:
1. Verifies the vault ATA + master ATA are the correct PDAs
2. Reads the vault ATA balance
3. If balance > 0, transfers the full balance to the master's ATA
4. Closes the vault ATA (recovering rent to the master)
5. Emits a `VaultTokensRecoveredEvent`

### Usage

```bash
# Dry-run first (preflight only, no transaction):
npx tsx scripts/recover-vault-tokens.ts --dry-run

# Live run with the default mint set
# (wSOL, USDC, USDT, BONK, WIF, mSOL, ORCA):
npx tsx scripts/recover-vault-tokens.ts

# Live run for specific mints (e.g. JUP):
npx tsx scripts/recover-vault-tokens.ts --mints <JUP_MINT>
```

The script is idempotent: re-running with the same mint list is safe
(zero-balance ATAs are skipped, recovered ATAs are closed and re-skip
on the next run).

### When to use it

- Pre-migration vaults that already had non-position token balances
  (e.g. dust JUP, manual buys).
- Vaults whose master manually closed positions off-protocol (sent
  tokens to the vault ATA themselves, or used a different DEX) and
  the protocol doesn't know about the position.
- After recovering, you can close the vault cleanly and start a fresh
  one on the new program (the old vault's positions will all be empty
  by then).

### Pre-flight

- Master must own the vault (signer check on-chain).
- Master must have ≥ 0.01 SOL for ATA rent (only the missing
  master ATAs are created; the script detects them and adds the
  create instructions automatically).
- Vault must already exist (run `migrate-master-vault.ts` first if
  the vault is on the pre-multi-position layout).
