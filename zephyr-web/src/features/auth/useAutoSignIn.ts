import { useEffect, useRef } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useAuthStore } from "./auth.store";
import { useAuthLogin } from "./useAuthLogin";
import { authFetch } from "../../core/query/authClient";

export function useAutoSignIn() {
  const { publicKey, connected, signMessage } = useWallet();
  const { authenticated, hydrated, checkingSession, setCheckingSession } = useAuthStore();
  const loginMutation = useAuthLogin();

  const attemptedRef = useRef(false);

  // 1️⃣ SILENT REFRESH CHECK
  useEffect(() => {
    if (!hydrated || authenticated || !checkingSession) return;

    const checkSession = async () => {
      console.log("🔍 Starting silent session check...");
      try {
        // This triggers the token refresh logic in authFetch
        await authFetch("/api/auth/me");
        console.log("✅ Silent refresh successful - user authenticated");
      } catch (err) {
        console.warn("ℹ️ Silent session check failed:", err instanceof Error ? err.message : err);
        console.log("ℹ️ No active session found, manual sign-in will be allowed");
      } finally {
        console.log("🏁 Silent session check complete, unlocking manual prompts");
        setCheckingSession(false);
      }
    };

    checkSession();
  }, [hydrated, authenticated, checkingSession, setCheckingSession]);

  // 2️⃣ FALLBACK TO MANUAL SIGN-IN
  useEffect(() => {
    if (!hydrated) return;
    if (checkingSession) return; // Wait until silent check is done
    if (!connected || !publicKey || !signMessage) return;
    if (authenticated) return;
    if (loginMutation.isPending) return;
    if (attemptedRef.current) return;

    attemptedRef.current = true;

    loginMutation.mutate({
      publicKey: publicKey.toBase58(),
      signMessage,
    });
  }, [
    hydrated,
    checkingSession,
    connected,
    authenticated,
    publicKey,
    signMessage,
    loginMutation,
  ]);
}
