import { useEffect, useRef } from "react";
import { useAuthStore } from "./auth.store";
import { authFetch } from "../../core/query/authClient";

export function useAuthRefresh() {
  const hydrated = useAuthStore((s) => s.hydrated);

  // 🛑 Prevents duplicate refresh attempts
  const attemptedRef = useRef(false);

  useEffect(() => {
    // Wait for hydration
    if (!hydrated || attemptedRef.current) return;

    const performRefresh = async () => {
      attemptedRef.current = true;

      // Read current state at call time — not from deps to avoid stale closure loops
      const { user, accessToken } = useAuthStore.getState();

      // If we have a user but no token, we need to try refreshing
      if (user && !accessToken) {
        console.log(
          "🔄 useAuthRefresh: Attempting silent session restoration...",
        );
        try {
          // This will trigger the refreshAccessToken logic in authFetch
          await authFetch("/api/v1/auth/me");
          console.log("✅ useAuthRefresh: Session restored successfully");
        } catch {
          console.log("ℹ️ useAuthRefresh: No valid session cookie found");
          // authFetch already handles logout() on failure
        }
      }

      // Mark auth as resolved regardless of success/failure
      useAuthStore.setState({ authResolved: true });
    };

    performRefresh();
  }, [hydrated]); // ← only hydrated: run once after store rehydrates
}
