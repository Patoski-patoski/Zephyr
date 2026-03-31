// import { useEffect } from "react";
// import { useWallet } from "@solana/wallet-adapter-react";
// import { useAuthStore } from "../../features/auth/auth.store"; 

// export function useRestoreAuth() {
//   const { connected, publicKey } = useWallet();
//   const { user, authenticated, hydrated, setAuth } = useAuthStore();

//   useEffect(() => {
//     if (!hydrated) return;
//     if (!connected || !publicKey) return;
//     if (authenticated) return;

//     if (user?.walletAddress === publicKey.toBase58()) {
//       setAuth(user);
//     }
//   }, [hydrated, connected, publicKey, authenticated, user, setAuth]);
// }

import { useEffect } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useAuthStore } from "../../features/auth/auth.store";
import { fetchUserVaults } from "../../api/vault.types";

export function useRestoreAuth() {
  const { connected, publicKey } = useWallet();
  const { user, authenticated, hydrated, accessToken, setAuth, setHasMasterVault } =
    useAuthStore();

  useEffect(() => {
    if (!hydrated) return;
    if (!connected || !publicKey) return;
    if (authenticated) return;
    if (!user || !accessToken) return;

    if (user.walletAddress === publicKey.toBase58()) {
      setAuth(user, accessToken);

      // Re-check vault status on restore
      fetchUserVaults(publicKey.toBase58())
        .then((data) => {
          setHasMasterVault(!!data?.masterExecutionVault);
        })
        .catch((err) => {
          console.error("RestoreAuth: Failed to fetch vaults", err);
          setHasMasterVault(false);
        });
    }
  }, [
    hydrated,
    connected,
    publicKey,
    authenticated,
    user,
    accessToken,
    setAuth,
    setHasMasterVault
  ]);
}
