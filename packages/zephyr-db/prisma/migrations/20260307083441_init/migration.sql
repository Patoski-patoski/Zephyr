-- AlterTable
ALTER TABLE "copier_vaults" ADD COLUMN     "daily_loss_limit_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "daily_loss_start_balance" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "last_day_reset" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "stop_loss_sell_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "stop_loss_trigger_bps" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "stop_loss_triggered" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "take_profit_sell_bps" SET DEFAULT 0,
ALTER COLUMN "take_profit_trigger_bps" SET DEFAULT 0;

-- AlterTable
ALTER TABLE "master_execution_vaults" ALTER COLUMN "take_profit_sell_bps" SET DEFAULT 0,
ALTER COLUMN "take_profit_trigger_bps" SET DEFAULT 0;

-- CreateTable
CREATE TABLE "nonces" (
    "id" TEXT NOT NULL,
    "wallet_address" TEXT NOT NULL,
    "nonce" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nonces_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "nonces_nonce_key" ON "nonces"("nonce");

-- CreateIndex
CREATE INDEX "nonces_wallet_address_idx" ON "nonces"("wallet_address");

-- CreateIndex
CREATE INDEX "nonces_expires_at_idx" ON "nonces"("expires_at");
