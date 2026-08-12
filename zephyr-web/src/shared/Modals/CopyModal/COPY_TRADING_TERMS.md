# Copy Trading — Terms & Defaults Guide

This guide explains the risk parameters in the **Copy Trading Setup** modal and
what happens when you leave fields blank.

---

## What happens if you leave the fields blank?

**Short answer:** you still get defaults. The vault is created with the values
from your saved Risk Settings (the `defaultRiskStore`), or the hard-coded
fallbacks in `VaultFlowModal.tsx`.

Important detail — the required fields in Step 1 (`StepOne.tsx`) do **not**
display their values; they only show gray placeholder text. But every field has
a real value initialized in the form state:

| Field | Default if left blank (fresh user) |
|---|---|
| Max Vault Drawdown | `20` % of vault |
| Max Trade Size | `5` % of vault |
| Max Entry Slippage | `0.5` % |
| Take Profit Target (optional) | `20` % |
| Stop Loss Override (optional) | `10` % of vault |
| Trailing Stop Distance | disabled ("Coming soon") |

These come from `defaultRiskStore.ts`. Two caveats:

1. **Your saved Settings override the table above.** If you changed Risk
   Settings in the Settings page, the persisted values are used instead.
2. **Optional Profit Parameters override the master trader.** If you fill Take
   Profit / Stop Loss, they override the trader's own settings. If left blank,
   the master trader's settings apply.

Also note: the vault is created (Step 2 → "Confirm & Create Vault",
`StepTwo.tsx`) with integer percentages, and the Solana program already
expects percentage values (`maxLossPct`, `maxTradeSizePct`, `maxDrawdownPct`).
They are converted to basis points on-chain (`pct * 100`), so the stored limits
scale automatically with your vault balance.

---

## Percent-based limits (Why?)

In the current UI all balance-relative limits — Max Vault Drawdown, Max Trade
Size, and Stop Loss Override — are entered and stored as **percentages of vault
equity**, not absolute SOL. This means a 5% trade size is always 5% whether the
vault holds 0.05 SOL or 50 SOL. The on-chain program stores integer percent
values (`maxLossPct`, `maxTradeSizePct`, `maxDrawdownPct`), so the UI now maps
directly to what the program accepts instead of converting SOL → % after the
deposit (the old conversion never ran because the deposit happens in a later
step).

---

## Term Definitions & Simple Examples

### AUM (Assets Under Management)
Total value a master trader manages across their own vault **plus** all the
copier vaults following them.

- **Example:** Master has 50 SOL in their own vault, and 10 copiers each
  deposited 5 SOL. AUM = 50 + (10 × 5) = **100 SOL**.

### Max Trade Size (% of vault)
Maximum portion of your vault equity your copier vault puts into a single copied
trade.

- **Example:** Max Trade Size = 5%, vault = 10 SOL. The master buys 10 SOL of a
  token; your vault replicates the trade with **0.5 SOL** (5%).

### Max Vault Drawdown (% of vault)
A hard stop: if your vault's equity drops by this percentage from its peak,
copying pauses. Protects you from sustained losses.

- **Example:** Max Drawdown = 20%. Your vault peaks at 10 SOL; if equity falls
  to 8 SOL (a −20% drop), trading stops until you reset/rebuild.

### Max Entry Slippage (%)
How much price movement you tolerate between the master's fill and your copy
fill. Higher = fills more easily but at a worse price.

- **Example:** Slippage = 0.5%. The master buys at 1.0000 USDC. Your copy
  accepts any fill up to **1.0050 USDC**. If the market moves more, the copy is
  skipped/reduced rather than overpaying.

### Take Profit Target (%)
Optional auto-close: when a copied position has gained this percentage, the
vault sells to lock in profit, overriding the master's exit.

- **Example:** Take Profit = 20%. Your copy of a 0.5 SOL position rises 20% →
  the vault sells automatically, even if the master is still holding.

### Stop Loss Override (% of vault)
Optional hard sell: if a copied position loses this percentage of your vault
equity, the vault exits immediately, overriding the master's stop loss.

- **Example:** Stop Loss Override = 10%, vault = 5 SOL. A 2 SOL copy drops
  0.5 SOL (10% of vault) in value → the vault sells instantly rather than
  following the master's wider stop.

### Trailing Stop Distance
Auto-adjusting stop that follows price up and locks in gains (currently
disabled — "Coming soon").

- **Example:** Trailing distance = 5%. Price rises 10% → stop moves up to 5%
  below the new high. If price reverses 5%, the position is closed, banking the
  gains instead of round-tripping back to zero.