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

---

## Force-Close: Reclaiming a Dead Vault (last resort)

### When to use it

A `migrate_master_vault` call may succeed at growing the account to
the new size (e.g. 488 bytes) but leave the data in a state that
Anchor cannot deserialize. The OLD `currentPosition: PositionData`
field was at a different byte offset than the NEW
`activePositions: [PositionData; 4]` field, and any byte that happens
to land in a region where the NEW layout has stricter type checking
(e.g. an enum variant that doesn't match `PositionState::Closed`)
will cause every subsequent Anchor op to fail with
`AccountDidNotDeserialize` (3003).

Symptoms:
- `migrate_master_vault` realloc succeeded (size grew on-chain)
- The post-migration log said "Post-migration re-deserialization
  advisory warning"
- `call_trade`, `withdraw_master`, even the normal `close_master_vault`
  all return `AccountDidNotDeserialize` on this vault
- The vault's PDA still exists, is owned by the program, holds its
  rent-exempt lamports, but is effectively bricked for Anchor ops

In this state, the master cannot:
- Open or close positions through the protocol
- Withdraw SOL or tokens through the protocol
- Close the vault through the normal `close_master_vault` instruction
  (it also uses `Account<'info, MasterExecutionVault>` and will
  fail the same way)

The new `force_close_master_vault` instruction provides an escape
hatch. It bypasses deserialization by reading only the
`master_wallet: Pubkey` field at a known offset (offset 0 of the
struct → offset 8 of the account data, after the 8-byte Anchor
discriminator) and confirming it matches the signer.

### What it does

1. Verifies the PDA matches `[b"master_vault", master.key()]`
2. Reads the stored `master_wallet` at offset 8 and confirms it
   matches the signer
3. Reallocs the account data to 0 bytes
4. Transfers all lamports from the vault to the master
5. Reassigns ownership to the System Program
6. Emits `MasterVaultForceClosedEvent`

After this, the PDA is uninitialized (0 data, 0 lamports, owned by
the System Program) and the master can call `initialize_master_vault`
again with the **same wallet** to get a fresh vault at the **same
PDA address**. This preserves the master's on-chain identity and
any external links to the vault address.

### Usage

```bash
# 1. Set cluster to mainnet in zephyr_program/Anchor.toml
#    (or pass ANCHOR_CLUSTER=mainnet as an env override)

# 2. Build + deploy the program with the new instruction
cd zephyr_program
anchor build
anchor deploy --provider.cluster mainnet

# 3. Run the force-close (use the master's own keypair, not the
#    deployer's authority.json)
npx tsx scripts/force-close-master-vault.ts \
  --keypair /path/to/master-mainnet.json \
  --yes

# 4. Recreate the vault at the same PDA via the frontend, or
#    invoke initialize_master_vault directly.
```

The script will:
- Derive the vault PDA from the master keypair
- Read the on-chain `master_wallet` (at offset 8) and confirm it
  matches the signer
- Print pre-flight info (size, lamports, master_wallet)
- Refuse to proceed without `--yes`
- Call `force_close_master_vault`
- Verify the PDA is now uninitialized

### Pre-flight

- The master wallet that originally created the vault must be the
  signer (the instruction reads the on-chain `master_wallet` and
  compares). Use the same keypair that was used to call
  `initialize_master_vault`.
- Master must have ≥ 0.005 SOL for the transaction fee. The reclaimed
  lamports (0.01 SOL rent) go back to the master.
- Vault must exist at the PDA (script aborts with a clear error
  if not).
- The program must be deployed with the `force_close_master_vault`
  instruction (rebuild + redeploy required).

### Safety notes

- This is **destructive and irreversible**. The vault data is wiped.
  Any pre-existing token balances in vault ATAs are NOT touched by
  this instruction — use `recover-vault-tokens.ts` first to sweep
  them, then run `force-close-master-vault.ts`.
- This instruction does NOT check `active_copier_count == 0` (the
  normal close does). Any copiers pointing at this dead vault are
  already broken (their own `Account<'info, MasterExecutionVault>`
  deserializations fail), so closing the vault does not make them
  worse — but they will also need to be force-closed or migrated
  separately.
- The `master_wallet` field is read at a fixed byte offset, which
  is safe because the OLD and NEW struct layouts both have
  `master_wallet: Pubkey` as the first field.

