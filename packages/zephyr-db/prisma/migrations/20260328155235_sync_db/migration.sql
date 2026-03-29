-- CreateEnum
CREATE TYPE "CandleInterval" AS ENUM ('S1', 'S5', 'M1', 'M5', 'M15', 'H1', 'D1');

-- CreateTable
CREATE TABLE "candles" (
    "id" TEXT NOT NULL,
    "pair" TEXT NOT NULL,
    "interval" "CandleInterval" NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "open" DECIMAL(20,8) NOT NULL,
    "high" DECIMAL(20,8) NOT NULL,
    "low" DECIMAL(20,8) NOT NULL,
    "close" DECIMAL(20,8) NOT NULL,
    "volume" DECIMAL(20,2) NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "candles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "candles_pair_interval_timestamp_idx" ON "candles"("pair", "interval", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "candles_pair_interval_timestamp_key" ON "candles"("pair", "interval", "timestamp");
