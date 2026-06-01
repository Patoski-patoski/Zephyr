-- Add oracle_price column to trades table for storing on-chain entry price
ALTER TABLE "trades" ADD COLUMN "oracle_price" DECIMAL(20, 8);
