export interface MasterVaultResponse {
  success: boolean;
  message: string;
  data: {
    id: string;
    vaultPda: string;
    masterWallet: string;
    programId: string;
    bump: number;
    successFeeBps: number;
    volumeFeeBps: number;
    totalDeposits: string;
    totalTrades: number;
    isPaused: boolean;
    createdAt: string;
    updatedAt: string;
  };
}

// export interface MasterVaultResponse {
//   success: boolean;
//   message: string;
//   data: {
//     id: string;
//     vaultPda: string;
//     masterWallet: string;
//     programId: string;
//     bump: number;
//     successFeeBps: number;
//     volumeFeeBps: number;
//     totalDeposits: string;
//     totalTrades: number;
//     isPaused: boolean;
//     createdAt: string;
//     updatedAt: string;
//   };
// }
export interface GetMasterVaultResponse {
  success: boolean;
  data: {
    id: string;
    vaultPda: string;
    masterWallet: string;
    programId: string;
    bump: number;
    successFeeBps: number;
    volumeFeeBps: number;
    totalDeposits: string;
    totalVolume: string;
    totalFeesEarned: string;
    totalTrades: number;
    isPaused: boolean;
    positionCounter: string;
    totalRealizedProfit: string;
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
    winRateBps: number;
    maxDrawdownBps: number;
    copierRetentionBps: number;
    createdAt: string;
    updatedAt: string;
  };
}