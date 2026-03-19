/*
  Warnings:

  - You are about to drop the column `success_fee_bbs` on the `master_execution_vaults` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "master_execution_vaults" DROP COLUMN "success_fee_bbs",
ADD COLUMN     "success_fee_bps" INTEGER NOT NULL DEFAULT 2000;
