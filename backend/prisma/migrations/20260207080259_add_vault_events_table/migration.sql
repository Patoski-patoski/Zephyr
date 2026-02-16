/*
  Warnings:

  - The values [VAULT_PAUSED,VAULT_RESUMED] on the enum `VaultEventType` will be removed. If these variants are still used in the database, this will fail.
  - The values [pending,confirmed,unconfirmed,failed] on the enum `VaultStatus` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `success_fee_percent` on the `master_execution_vaults` table. All the data in the column will be lost.
  - You are about to drop the column `volume_fee_percent` on the `master_execution_vaults` table. All the data in the column will be lost.
  - You are about to alter the column `total_volume` on the `master_execution_vaults` table. The data in that column could be lost. The data in that column will be cast from `Decimal(20,8)` to `BigInt`.
  - You are about to alter the column `total_fees_earned` on the `master_execution_vaults` table. The data in that column could be lost. The data in that column will be cast from `Decimal(20,8)` to `BigInt`.
  - You are about to drop the column `amount_in` on the `trades` table. All the data in the column will be lost.
  - You are about to drop the column `amount_out` on the `trades` table. All the data in the column will be lost.
  - You are about to drop the column `created_at` on the `vault_events` table. All the data in the column will be lost.
  - A unique constraint covering the columns `[tx_signature]` on the table `vault_events` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `amount_in_decimal` to the `trades` table without a default value. This is not possible if the table is not empty.
  - Added the required column `amount_in_raw` to the `trades` table without a default value. This is not possible if the table is not empty.
  - Added the required column `amount_ou_decimalt` to the `trades` table without a default value. This is not possible if the table is not empty.
  - Added the required column `updatedAt` to the `vault_events` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "VaultEventType_new" AS ENUM ('VAULT_CREATED', 'DEPOSIT', 'WITHDRAWAL', 'TRADE_EXECUTED', 'STATUS_CHANGED');
ALTER TABLE "vault_events" ALTER COLUMN "event_type" TYPE "VaultEventType_new" USING ("event_type"::text::"VaultEventType_new");
ALTER TYPE "VaultEventType" RENAME TO "VaultEventType_old";
ALTER TYPE "VaultEventType_new" RENAME TO "VaultEventType";
DROP TYPE "public"."VaultEventType_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "VaultStatus_new" AS ENUM ('PENDING', 'ACTIVE', 'INACTIVE', 'FAILED');
ALTER TABLE "public"."copier_vaults" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "copier_vaults" ALTER COLUMN "status" TYPE "VaultStatus_new" USING ("status"::text::"VaultStatus_new");
ALTER TYPE "VaultStatus" RENAME TO "VaultStatus_old";
ALTER TYPE "VaultStatus_new" RENAME TO "VaultStatus";
DROP TYPE "public"."VaultStatus_old";
ALTER TABLE "copier_vaults" ALTER COLUMN "status" SET DEFAULT 'PENDING';
COMMIT;

-- AlterTable
ALTER TABLE "copier_vaults" ADD COLUMN     "allocation_percentage" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN     "fees_owed" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "peak_balance" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "winning_trades" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "copy_ratio" SET DEFAULT 1.0,
ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "master_execution_vaults" DROP COLUMN "success_fee_percent",
DROP COLUMN "volume_fee_percent",
ADD COLUMN     "success_fee_bbs" INTEGER NOT NULL DEFAULT 2000,
ADD COLUMN     "total_deposits" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "volume_fee_bps" INTEGER NOT NULL DEFAULT 50,
ALTER COLUMN "total_volume" SET DEFAULT 0,
ALTER COLUMN "total_volume" SET DATA TYPE BIGINT,
ALTER COLUMN "total_fees_earned" SET DEFAULT 0,
ALTER COLUMN "total_fees_earned" SET DATA TYPE BIGINT;

-- AlterTable
ALTER TABLE "trades" DROP COLUMN "amount_in",
DROP COLUMN "amount_out",
ADD COLUMN     "amount_in_decimal" DECIMAL(20,8) NOT NULL,
ADD COLUMN     "amount_in_raw" BIGINT NOT NULL,
ADD COLUMN     "amount_ou_decimalt" DECIMAL(20,8) NOT NULL,
ADD COLUMN     "amount_out_raw" BIGINT;

-- AlterTable
ALTER TABLE "vault_events" DROP COLUMN "created_at",
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "processed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "vault_events_tx_signature_key" ON "vault_events"("tx_signature");

-- CreateIndex
CREATE INDEX "vault_events_processed_idx" ON "vault_events"("processed");
