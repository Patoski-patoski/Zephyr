export const queryKeys = {
  wallet: {
    balance: (address: string) => ["wallet", "balance", address],
  },
  vault: {
    balance: (address: string) => ["vault", "balance", address],
  },
};
