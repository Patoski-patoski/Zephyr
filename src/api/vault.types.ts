// src/api/vault.ts
import { API_BASE } from "../core/query/authClient";

export const createMasterVault = async (masterWallet: string) => {
  const res = await fetch(`${API_BASE}/api/vaults/master_vault`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "ngrok-skip-browser-warning": "true",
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
  const res = await fetch(`${API_BASE}/api/users/${address}/vaults`, {
    headers: {
      "Content-Type": "application/json",
      "ngrok-skip-browser-warning": "true",
    },
    credentials: "include",
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.message || "Failed to fetch user vaults");
  }

  return data; // Returns { success, copierVaults, masterExecutionVault }
};

export const fetchMasterVault = async (masterWallet: string) => {
  const res = await fetch(`${API_BASE}/api/vaults/master/${masterWallet}`, {
    headers: {
      "Content-Type": "application/json",
      "ngrok-skip-browser-warning": "true",
    },
    credentials: "include",
  });

  if (!res.ok) {
    if (res.status === 404) {
      return null;
    }
    const data = await res.json();
    throw new Error(data.message || "Failed to fetch master vault");
  }

  return res.json(); // { success: true, data: { ... } }
};
