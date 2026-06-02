-- Add stop-loss columns to master_execution_vaults
ALTER TABLE "master_execution_vaults" 
  ADD COLUMN "stop_loss_trigger_bps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "stop_loss_sell_bps" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "stop_loss_triggered" BOOLEAN NOT NULL DEFAULT false;
