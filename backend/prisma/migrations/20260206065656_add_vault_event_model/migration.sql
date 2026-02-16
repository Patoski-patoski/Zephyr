-- CreateEnum
CREATE TYPE "VaultEventType" AS ENUM ('VAULT_CREATED', 'DEPOSIT', 'WITHDRAWAL', 'TRADE_EXECUTED', 'VAULT_PAUSED', 'VAULT_RESUMED');

-- CreateTable
CREATE TABLE "vault_events" (
    "id" TEXT NOT NULL,
    "event_type" "VaultEventType" NOT NULL,
    "vault_address" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tx_signature" TEXT,
    "data" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vault_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vault_events_vault_address_idx" ON "vault_events"("vault_address");

-- CreateIndex
CREATE INDEX "vault_events_event_type_idx" ON "vault_events"("event_type");

-- CreateIndex
CREATE INDEX "vault_events_timestamp_idx" ON "vault_events"("timestamp");
