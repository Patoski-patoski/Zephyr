/*
  Warnings:

  - You are about to drop the column `auto_copy` on the `copier_vaults` table. All the data in the column will be lost.
  - You are about to drop the column `is_active` on the `copier_vaults` table. All the data in the column will be lost.
  - You are about to drop the column `last_trade_at` on the `copier_vaults` table. All the data in the column will be lost.
  - You are about to drop the column `status` on the `copier_vaults` table. All the data in the column will be lost.
  - You are about to drop the column `total_pnl` on the `copier_vaults` table. All the data in the column will be lost.
  - You are about to drop the column `win_rate` on the `copier_vaults` table. All the data in the column will be lost.
  - You are about to drop the column `is_active` on the `master_execution_vaults` table. All the data in the column will be lost.
  - You are about to drop the column `last_trade_at` on the `master_execution_vaults` table. All the data in the column will be lost.
  - Added the required column `take_profit_sell_bps` to the `copier_vaults` table without a default value. This is not possible if the table is not empty.
  - Added the required column `take_profit_trigger_bps` to the `copier_vaults` table without a default value. This is not possible if the table is not empty.
  - Added the required column `take_profit_sell_bps` to the `master_execution_vaults` table without a default value. This is not possible if the table is not empty.
  - Added the required column `take_profit_trigger_bps` to the `master_execution_vaults` table without a default value. This is not possible if the table is not empty.

*/
-- DropIndex
DROP INDEX "copier_vaults_is_active_idx";

-- DropIndex
DROP INDEX "master_execution_vaults_is_active_idx";

-- AlterTable
ALTER TABLE "copier_vaults" DROP COLUMN "auto_copy",
DROP COLUMN "is_active",
DROP COLUMN "last_trade_at",
DROP COLUMN "status",
DROP COLUMN "total_pnl",
DROP COLUMN "win_rate",
ADD COLUMN     "allow_reentry_after_full_exit" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "copy_active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "copy_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "high_water_mark" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "last_synced_position_id" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "take_profit_sell_bps" INTEGER NOT NULL,
ADD COLUMN     "take_profit_trigger_bps" INTEGER NOT NULL,
ADD COLUMN     "total_realized_profit" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "master_execution_vaults" DROP COLUMN "is_active",
DROP COLUMN "last_trade_at",
ADD COLUMN     "high_water_mark" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "position_counter" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "take_profit_sell_bps" INTEGER NOT NULL,
ADD COLUMN     "take_profit_trigger_bps" INTEGER NOT NULL,
ADD COLUMN     "total_realized_profit" BIGINT NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "copier_vaults_is_paused_idx" ON "copier_vaults"("is_paused");

-- CreateIndex
CREATE INDEX "master_execution_vaults_is_paused_idx" ON "master_execution_vaults"("is_paused");
