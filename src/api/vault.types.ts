// src/api/vault.ts
export const createMasterVault = async (masterWallet: string) => {
  const res = await fetch("/api/vaults/master_vault", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include", // sends auth cookie for the 401 check
    body: JSON.stringify({ masterWallet }),
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.message || "Failed to create master vault");
  }

  return data; // { success, message, data: { vaultPda, ... } }
};

export const fetchUserVaults = async (address: string) => {
  const res = await fetch(`/api/users/${address}/vaults`, {
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch user vaults");
  }

  return data; // Returns { success, copierVaults, masterExecutionVault }
};
