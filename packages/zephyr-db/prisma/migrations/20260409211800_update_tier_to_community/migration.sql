-- Migration: Update current_tier from 0 (Unranked) to 1 (Community Trader)
-- 
-- Context: New vaults now start at tier 1 (Community Trader) instead of tier 0.
-- This migration updates all existing vaults that were created before this change
-- to be consistent with the new behavior.
--
-- Author: Zephyr Team
-- Date: 2026-04-09

UPDATE master_execution_vaults
SET current_tier = 1
WHERE current_tier = 0;
