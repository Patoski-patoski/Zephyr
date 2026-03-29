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
