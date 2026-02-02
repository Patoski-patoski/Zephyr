-- CreateEnum
CREATE TYPE "VaultStatus" AS ENUM ('pending', 'confirm', 'uncomfirmed', 'failed');

-- AlterTable
ALTER TABLE "vaults" ADD COLUMN     "status" "VaultStatus" NOT NULL DEFAULT 'pending';
