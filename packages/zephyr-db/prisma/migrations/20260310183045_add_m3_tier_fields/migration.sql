-- CreateEnum
CREATE TYPE "TierChangeType" AS ENUM ('UPGRADE', 'DOWNGRADE_STAGED', 'DOWNGRADE_APPROVED', 'DOWNGRADE_REJECTED', 'ADMIN_SET');

-- AlterTable
ALTER TABLE "master_execution_vaults" ADD COLUMN     "copier_retention_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "current_tier" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "days_active" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "max_drawdown_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pending_downgrade_tier" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rolling_aum_usd" DECIMAL(20,2) NOT NULL DEFAULT 0,
ADD COLUMN     "rolling_volume_usd" DECIMAL(20,2) NOT NULL DEFAULT 0,
ADD COLUMN     "tier_confirmed_slot" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "verified_flags" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "win_rate_bps" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "performance_snapshots" (
    "id" TEXT NOT NULL,
    "master_execution_vault_id" TEXT NOT NULL,
    "snapshot_date" DATE NOT NULL,
    "daily_volume_usd" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "daily_trades" INTEGER NOT NULL DEFAULT 0,
    "daily_winning_trades" INTEGER NOT NULL DEFAULT 0,
    "daily_fees_earned_raw" BIGINT NOT NULL DEFAULT 0,
    "rolling_30d_volume_usd" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "rolling_30d_aum_usd" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "total_trades_lifetime" INTEGER NOT NULL DEFAULT 0,
    "win_rate_bps" INTEGER NOT NULL DEFAULT 0,
    "max_drawdown_bps" INTEGER NOT NULL DEFAULT 0,
    "copier_count" INTEGER NOT NULL DEFAULT 0,
    "copier_retention_bps" INTEGER NOT NULL DEFAULT 0,
    "tier_at_snapshot" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "performance_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tier_history_entries" (
    "id" TEXT NOT NULL,
    "master_execution_vault_id" TEXT NOT NULL,
    "from_tier" INTEGER NOT NULL,
    "to_tier" INTEGER NOT NULL,
    "change_type" "TierChangeType" NOT NULL,
    "confirmed_slot" BIGINT NOT NULL,
    "tx_signature" TEXT,
    "actor_wallet" TEXT,
    "criteria_snapshot" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tier_history_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "performance_snapshots_master_execution_vault_id_idx" ON "performance_snapshots"("master_execution_vault_id");

-- CreateIndex
CREATE INDEX "performance_snapshots_snapshot_date_idx" ON "performance_snapshots"("snapshot_date");

-- CreateIndex
CREATE UNIQUE INDEX "performance_snapshots_master_execution_vault_id_snapshot_da_key" ON "performance_snapshots"("master_execution_vault_id", "snapshot_date");

-- CreateIndex
CREATE INDEX "tier_history_entries_master_execution_vault_id_idx" ON "tier_history_entries"("master_execution_vault_id");

-- CreateIndex
CREATE INDEX "tier_history_entries_created_at_idx" ON "tier_history_entries"("created_at");

-- CreateIndex
CREATE INDEX "tier_history_entries_change_type_idx" ON "tier_history_entries"("change_type");

-- CreateIndex
CREATE INDEX "master_execution_vaults_current_tier_idx" ON "master_execution_vaults"("current_tier");

-- CreateIndex
CREATE INDEX "master_execution_vaults_rolling_volume_usd_idx" ON "master_execution_vaults"("rolling_volume_usd" DESC);

-- AddForeignKey
ALTER TABLE "performance_snapshots" ADD CONSTRAINT "performance_snapshots_master_execution_vault_id_fkey" FOREIGN KEY ("master_execution_vault_id") REFERENCES "master_execution_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tier_history_entries" ADD CONSTRAINT "tier_history_entries_master_execution_vault_id_fkey" FOREIGN KEY ("master_execution_vault_id") REFERENCES "master_execution_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;
