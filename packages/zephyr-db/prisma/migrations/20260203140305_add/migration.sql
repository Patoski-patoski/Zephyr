-- CreateEnum
CREATE TYPE "VaultStatus" AS ENUM ('pending', 'confirmed', 'unconfirmed', 'failed');

-- CreateEnum
CREATE TYPE "VaultType" AS ENUM ('MASTER', 'COPIER');

-- CreateEnum
CREATE TYPE "TradeStatus" AS ENUM ('PENDING', 'CONFIRMED', 'FAILED');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "wallet_address" TEXT NOT NULL,
    "display_name" TEXT,
    "bio" TEXT,
    "avatar" TEXT,
    "refresh_token" TEXT,
    "is_master" BOOLEAN NOT NULL DEFAULT false,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "master_execution_vaults" (
    "id" TEXT NOT NULL,
    "vault_pda" TEXT NOT NULL,
    "master_wallet" TEXT NOT NULL,
    "program_id" TEXT NOT NULL,
    "bump" INTEGER NOT NULL,
    "success_fee_percent" DECIMAL(5,2) NOT NULL DEFAULT 20.0,
    "volume_fee_percent" DECIMAL(5,2) NOT NULL DEFAULT 0.5,
    "total_volume" DECIMAL(20,8) NOT NULL DEFAULT 0,
    "total_fees_earned" DECIMAL(20,8) NOT NULL DEFAULT 0,
    "total_trades" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_paused" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "last_trade_at" TIMESTAMP(3),

    CONSTRAINT "master_execution_vaults_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "copier_vaults" (
    "id" TEXT NOT NULL,
    "vault_pda" TEXT NOT NULL,
    "copier_wallet" TEXT NOT NULL,
    "custom_name" TEXT,
    "master_execution_vault_id" TEXT NOT NULL,
    "master_execution_vault_pda" TEXT NOT NULL,
    "program_id" TEXT NOT NULL,
    "bump" INTEGER NOT NULL,
    "balance" BIGINT NOT NULL DEFAULT 0,
    "total_deposited" BIGINT NOT NULL DEFAULT 0,
    "max_loss_pct" INTEGER NOT NULL,
    "max_trade_size_pct" INTEGER NOT NULL,
    "max_drawdown_pct" INTEGER NOT NULL,
    "copy_ratio" DECIMAL(5,2) NOT NULL DEFAULT 100,
    "auto_copy" BOOLEAN NOT NULL DEFAULT true,
    "status" "VaultStatus" NOT NULL DEFAULT 'pending',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_paused" BOOLEAN NOT NULL DEFAULT false,
    "total_pnl" DECIMAL(20,8) NOT NULL DEFAULT 0,
    "total_trades" INTEGER NOT NULL DEFAULT 0,
    "win_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "last_trade_at" TIMESTAMP(3),

    CONSTRAINT "copier_vaults_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trades" (
    "id" TEXT NOT NULL,
    "vault_pda" TEXT NOT NULL,
    "vault_type" "VaultType" NOT NULL,
    "master_trade_id" TEXT,
    "master_execution_vault_id" TEXT,
    "copier_vault_id" TEXT,
    "signature" TEXT NOT NULL,
    "token_in" TEXT NOT NULL,
    "token_out" TEXT NOT NULL,
    "amount_in" DECIMAL(20,8) NOT NULL,
    "amount_out" DECIMAL(20,8) NOT NULL,
    "slippage" DECIMAL(5,2) NOT NULL,
    "price_impact" DECIMAL(5,2),
    "route" JSONB,
    "status" "TradeStatus" NOT NULL DEFAULT 'PENDING',
    "error_message" TEXT,
    "executed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmed_at" TIMESTAMP(3),

    CONSTRAINT "trades_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_wallet_address_key" ON "users"("wallet_address");

-- CreateIndex
CREATE UNIQUE INDEX "master_execution_vaults_vault_pda_key" ON "master_execution_vaults"("vault_pda");

-- CreateIndex
CREATE UNIQUE INDEX "master_execution_vaults_master_wallet_key" ON "master_execution_vaults"("master_wallet");

-- CreateIndex
CREATE INDEX "master_execution_vaults_vault_pda_idx" ON "master_execution_vaults"("vault_pda");

-- CreateIndex
CREATE INDEX "master_execution_vaults_master_wallet_idx" ON "master_execution_vaults"("master_wallet");

-- CreateIndex
CREATE INDEX "master_execution_vaults_is_active_idx" ON "master_execution_vaults"("is_active");

-- CreateIndex
CREATE INDEX "master_execution_vaults_created_at_idx" ON "master_execution_vaults"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "copier_vaults_vault_pda_key" ON "copier_vaults"("vault_pda");

-- CreateIndex
CREATE INDEX "copier_vaults_vault_pda_idx" ON "copier_vaults"("vault_pda");

-- CreateIndex
CREATE INDEX "copier_vaults_copier_wallet_idx" ON "copier_vaults"("copier_wallet");

-- CreateIndex
CREATE INDEX "copier_vaults_master_execution_vault_id_idx" ON "copier_vaults"("master_execution_vault_id");

-- CreateIndex
CREATE INDEX "copier_vaults_master_execution_vault_pda_idx" ON "copier_vaults"("master_execution_vault_pda");

-- CreateIndex
CREATE INDEX "copier_vaults_is_active_idx" ON "copier_vaults"("is_active");

-- CreateIndex
CREATE INDEX "copier_vaults_created_at_idx" ON "copier_vaults"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "copier_vaults_created_at_id_key" ON "copier_vaults"("created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "trades_signature_key" ON "trades"("signature");

-- CreateIndex
CREATE INDEX "trades_vault_pda_idx" ON "trades"("vault_pda");

-- CreateIndex
CREATE INDEX "trades_vault_type_idx" ON "trades"("vault_type");

-- CreateIndex
CREATE INDEX "trades_master_trade_id_idx" ON "trades"("master_trade_id");

-- CreateIndex
CREATE INDEX "trades_master_execution_vault_id_idx" ON "trades"("master_execution_vault_id");

-- CreateIndex
CREATE INDEX "trades_copier_vault_id_idx" ON "trades"("copier_vault_id");

-- CreateIndex
CREATE INDEX "trades_signature_idx" ON "trades"("signature");

-- CreateIndex
CREATE INDEX "trades_executed_at_idx" ON "trades"("executed_at");

-- AddForeignKey
ALTER TABLE "master_execution_vaults" ADD CONSTRAINT "master_execution_vaults_master_wallet_fkey" FOREIGN KEY ("master_wallet") REFERENCES "users"("wallet_address") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "copier_vaults" ADD CONSTRAINT "copier_vaults_copier_wallet_fkey" FOREIGN KEY ("copier_wallet") REFERENCES "users"("wallet_address") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "copier_vaults" ADD CONSTRAINT "copier_vaults_master_execution_vault_id_fkey" FOREIGN KEY ("master_execution_vault_id") REFERENCES "master_execution_vaults"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trades" ADD CONSTRAINT "trades_master_execution_vault_id_fkey" FOREIGN KEY ("master_execution_vault_id") REFERENCES "master_execution_vaults"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trades" ADD CONSTRAINT "trades_copier_vault_id_fkey" FOREIGN KEY ("copier_vault_id") REFERENCES "copier_vaults"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trades" ADD CONSTRAINT "trades_master_trade_id_fkey" FOREIGN KEY ("master_trade_id") REFERENCES "trades"("id") ON DELETE SET NULL ON UPDATE CASCADE;
