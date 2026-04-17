-- Backfill masterExecutionVaultId for existing trades
-- This links trades to their master execution vault based on vaultPda

UPDATE "Trade" t
SET "masterExecutionVaultId" = (
    SELECT mev.id
    FROM "MasterExecutionVault" mev
    WHERE mev."vaultPda" = t."vaultPda"
    LIMIT 1
)
WHERE t."vaultType" = 'MASTER'
  AND t."masterExecutionVaultId" IS NULL
  AND EXISTS (
    SELECT 1 FROM "MasterExecutionVault" mev
    WHERE mev."vaultPda" = t."vaultPda"
  );
