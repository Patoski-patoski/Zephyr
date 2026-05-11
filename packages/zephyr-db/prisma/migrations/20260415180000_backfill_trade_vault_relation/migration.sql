-- Backfill masterExecutionVaultId for existing trades
-- This links trades to their master execution vault based on vaultPda

UPDATE "trades" t
SET "master_execution_vault_id" = (
    SELECT mev.id
    FROM "master_execution_vaults" mev
    WHERE mev."vault_pda" = t."vault_pda"
    LIMIT 1
)
WHERE t."vault_type" = 'MASTER'
  AND t."master_execution_vault_id" IS NULL
  AND EXISTS (
    SELECT 1 FROM "master_execution_vaults" mev
    WHERE mev."vault_pda" = t."vault_pda"
  );
