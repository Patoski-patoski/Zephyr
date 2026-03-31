import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "./auth.store";
import type { AuthUser } from "./auth.types";
import { authFetch } from "../../core/query/authClient";
import { fetchUserVaults } from "../../api/vault.types";

export function useAuthLogin() {
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((s) => s.setAuth);
  const setHasMasterVault = useAuthStore((s) => s.setHasMasterVault);

  return useMutation<
    AuthUser,
    Error,
    {
      publicKey: string;
      signMessage: (msg: Uint8Array) => Promise<Uint8Array>;
    }
  >({
    mutationFn: async ({ publicKey, signMessage }) => {
      // ⚠️ New safety check: ensure wallet is connected
      if (!publicKey || !signMessage) {
        throw new Error("Wallet not connected or signMessage function missing");
      }

      // 1️⃣ Request nonce
      const { message: nonceMessage, nonce } = await authFetch<{
        message: string;
        nonce: string;
      }>("/api/auth/nonce", {
        method: "POST",
        body: JSON.stringify({ walletAddress: publicKey }),
      });

      const encodedMessage = new TextEncoder().encode(nonceMessage);
      const signatureBytes = await signMessage(encodedMessage);
      const signature = Array.from(signatureBytes);
      console.log("Nonce message returned from backend:", nonceMessage);
      console.log("Nonce value returned from backend:", nonce);

      // 2️⃣ Verify
      const { user, accessToken } = await authFetch<{
        success: boolean;
        accessToken: string;
        user: AuthUser;
      }>("/api/auth/verify", {
        method: "POST",
        body: JSON.stringify({
          walletAddress: publicKey,
          signature,
          message: nonceMessage,
        }),
      });

      setAuth(user, accessToken);

      // 3️⃣ Check for master vault immediately after login
      try {
        const userVaults = await fetchUserVaults(publicKey);
        setHasMasterVault(!!userVaults?.masterExecutionVault);
      } catch (error) {
        console.error("Failed to fetch user vaults during login:", error);
        setHasMasterVault(false);
      }

      return user;
    },

    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["auth-me"] });
    },
  });
}
