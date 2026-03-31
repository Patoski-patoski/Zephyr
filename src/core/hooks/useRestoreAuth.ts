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
import { fetchMasterVault } from "../../api/vault.types";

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
      fetchMasterVault(publicKey.toBase58())
        .then((res) => {
          setHasMasterVault(!!(res && res.success && res.data));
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
