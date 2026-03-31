export const queryKeys = {
  wallet: {
    balance: (address: string) => ["wallet", "balance", address],
  },
  user: {
    vaults: (address: string) => ["user", "vaults", address],
  },
};
