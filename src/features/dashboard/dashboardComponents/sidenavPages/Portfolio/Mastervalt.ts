export interface MasterVaultData {
  id: string;
  vaultPda: string;
  masterWallet: string;
  programId: string;
  bump: number;
  successFeeBps: number; // performance fee in basis points (2000 = 20%)
  volumeFeeBps: number; // volume fee in basis points (50 = 0.5%)
  totalDeposits: string; // lamports as string → divide by 1e9 for SOL
  totalVolume: string; // lamports as string
  totalFeesEarned: string; // lamports as string → divide by 1e9 for SOL
  totalTrades: number;
  isPaused: boolean;
  positionCounter: string;
  totalRealizedProfit: string; // lamports as string
  takeProfitTriggerBps: number;
  takeProfitSellBps: number;
  highWaterMark: string;
  verifiedFlags: number;
  currentTier: number;
  pendingDowngradeTier: number;
  tierConfirmedSlot: string;
  rollingVolumeUsd: string;
  rollingAumUsd: string;
  daysActive: number;
  winRateBps: number; // win rate in basis points (e.g. 6500 = 65%)
  maxDrawdownBps: number; // max drawdown in basis points
  copierRetentionBps: number;
  createdAt: string; // ISO date string
  updatedAt: string; // ISO date string
}

export interface GetMasterVaultResponse {
  success: boolean;
  data: MasterVaultData;
}
