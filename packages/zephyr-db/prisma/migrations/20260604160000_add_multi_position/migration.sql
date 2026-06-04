-- Multi-position migration: add Position table and extend Trade with tradeType/assetMint
--
-- 1. Add the two new enum types
-- 2. Add trade_type + asset_mint as nullable (so the ALTER can succeed on existing rows)
-- 3. Backfill from existing data
-- 4. Tighten to NOT NULL
-- 5. Add the new indexes
-- 6. Create the positions table

-- ── 1. New enums ────────────────────────────────────────────────────────────

CREATE TYPE "TradeType" AS ENUM ('BUY', 'SELL', 'PARTIAL_SELL');
CREATE TYPE "PositionStateDb" AS ENUM ('CLOSED', 'OPEN', 'PARTIAL_CLOSED');

-- ── 2. Extend trades (nullable first) ──────────────────────────────────────

ALTER TABLE "trades"
  ADD COLUMN "trade_type" "TradeType",
  ADD COLUMN "asset_mint" TEXT;

-- ── 3. Backfill ────────────────────────────────────────────────────────────
--
-- Derive tradeType and assetMint from tokenIn/tokenOut:
--   • BUY  : tokenIn is SOL or USDC, tokenOut is the asset → assetMint = tokenOut
--   • SELL : tokenIn is the asset, tokenOut is SOL or USDC → assetMint = tokenIn
--
-- We assume the standard quote mints: wSOL and USDC. Any trade that doesn't
-- match is labelled SELL with assetMint = tokenIn (best-effort fallback for
-- edge cases like USDC -> JUP -> SOL mirror patterns).

UPDATE "trades" t
SET
  "trade_type" = CASE
    WHEN t."token_in" IN (
      'So11111111111111111111111111111111111111112',  -- wSOL
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'  -- USDC
    ) THEN 'BUY'::"TradeType"
    WHEN t."token_out" IN (
      'So11111111111111111111111111111111111111112',
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
    ) THEN 'SELL'::"TradeType"
    ELSE 'BUY'::"TradeType"
  END,
  "asset_mint" = CASE
    WHEN t."token_in" IN (
      'So11111111111111111111111111111111111111112',
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
    ) THEN t."token_out"
    WHEN t."token_out" IN (
      'So11111111111111111111111111111111111111112',
      'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
    ) THEN t."token_in"
    ELSE t."token_out"
  END
WHERE t."trade_type" IS NULL OR t."asset_mint" IS NULL;

-- ── 4. Tighten to NOT NULL ─────────────────────────────────────────────────

ALTER TABLE "trades"
  ALTER COLUMN "trade_type" SET NOT NULL,
  ALTER COLUMN "asset_mint" SET NOT NULL;

-- Default for any future rows (defensive — the indexer should always set it)
ALTER TABLE "trades"
  ALTER COLUMN "trade_type" SET DEFAULT 'BUY'::"TradeType";

-- ── 5. New indexes ─────────────────────────────────────────────────────────

CREATE INDEX "trades_asset_mint_idx" ON "trades" ("asset_mint");
CREATE INDEX "trades_vault_pda_asset_mint_idx" ON "trades" ("vault_pda", "asset_mint");

-- ── 6. Position table (per-slot state) ─────────────────────────────────────

CREATE TABLE "positions" (
  "id" TEXT NOT NULL,
  "vault_pda" TEXT NOT NULL,
  "vault_type" "VaultType" NOT NULL,
  "asset_mint" TEXT NOT NULL,
  "position_id" BIGINT NOT NULL DEFAULT 0,
  "state" "PositionStateDb" NOT NULL DEFAULT 'CLOSED',
  "entry_price" BIGINT NOT NULL DEFAULT 0,
  "size" BIGINT NOT NULL DEFAULT 0,
  "realized_profit" BIGINT NOT NULL DEFAULT 0,
  "profit_taken" BOOLEAN NOT NULL DEFAULT false,
  "opened_at" TIMESTAMP(3),
  "last_updated" TIMESTAMP(3) NOT NULL,
  "master_execution_vault_id" TEXT,
  "copier_vault_id" TEXT,
  CONSTRAINT "positions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "positions_vault_pda_vault_type_asset_mint_key"
  ON "positions" ("vault_pda", "vault_type", "asset_mint");
CREATE INDEX "positions_vault_pda_idx" ON "positions" ("vault_pda");
CREATE INDEX "positions_asset_mint_idx" ON "positions" ("asset_mint");
CREATE INDEX "positions_state_idx" ON "positions" ("state");
CREATE INDEX "positions_master_execution_vault_id_idx"
  ON "positions" ("master_execution_vault_id");
CREATE INDEX "positions_copier_vault_id_idx" ON "positions" ("copier_vault_id");
CREATE INDEX "positions_vault_pda_state_idx" ON "positions" ("vault_pda", "state");

ALTER TABLE "positions"
  ADD CONSTRAINT "positions_master_execution_vault_id_fkey"
  FOREIGN KEY ("master_execution_vault_id")
  REFERENCES "master_execution_vaults"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "positions"
  ADD CONSTRAINT "positions_copier_vault_id_fkey"
  FOREIGN KEY ("copier_vault_id")
  REFERENCES "copier_vaults"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
