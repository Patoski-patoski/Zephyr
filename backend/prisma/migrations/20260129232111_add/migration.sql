/*
  Warnings:

  - The values [uncomfirmed] on the enum `VaultStatus` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "VaultStatus_new" AS ENUM ('pending', 'confirm', 'unconfirmed', 'failed');
ALTER TABLE "public"."vaults" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "vaults" ALTER COLUMN "status" TYPE "VaultStatus_new" USING ("status"::text::"VaultStatus_new");
ALTER TYPE "VaultStatus" RENAME TO "VaultStatus_old";
ALTER TYPE "VaultStatus_new" RENAME TO "VaultStatus";
DROP TYPE "public"."VaultStatus_old";
ALTER TABLE "vaults" ALTER COLUMN "status" SET DEFAULT 'pending';
COMMIT;
