import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AuthUser } from "./auth.types";
import { API_BASE } from "../../core/query/authClient";

type AuthState = {
  authenticated: boolean;
  user: AuthUser | null;
  accessToken: string | null;

  hydrated: boolean;
  authResolved: boolean;
  checkingSession: boolean;

  setAuth: (user: AuthUser, token: string) => void;
  setCheckingSession: (checking: boolean) => void;
  logout: () => void;
  
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      authenticated: false,
      user: null,
      accessToken: null,

      hydrated: false,
      authResolved: false,
      checkingSession: true, // Start as true to block auto-sign-in

      setAuth: (user, token) =>
        set({
          authenticated: true,
          user,
          accessToken: token,
          authResolved: true,
          checkingSession: false,
        }),

      setCheckingSession: (checking) => set({ checkingSession: checking }),

      logout: async () => {
        set({
          authenticated: false,
          user: null,
          accessToken: null,
          authResolved: true,
          checkingSession: false,
        });

        try {
          await fetch(`${API_BASE}/api/auth/logout`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "ngrok-skip-browser-warning": "true",
            },
            credentials: "include",
          });
        } catch (err) {
          console.error("Logout API call failed:", err);
        }
      },
    }),
    {
      name: "auth-storage",
      // Only persist user data - NOT accessToken (stored in httpOnly cookie)
      // Also NOT authenticated - we'll determine this on rehydration based on user presence
      partialize: (state) => ({
        user: state.user,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.hydrated = true;

          // If no user exists, auth is "resolved" (we're just not logged in)
          if (!state.user) {
            state.authResolved = true;
          }

          // Determine authenticated based on whether user exists
          if (state.user && !state.accessToken) {
            // User exists but no token - needs refresh
            state.authenticated = false;
          }
        }
      },
    },
  ),
);
