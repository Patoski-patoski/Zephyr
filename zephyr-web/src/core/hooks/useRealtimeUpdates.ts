import { useEffect, useRef } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "../../features/auth/auth.store";
import { API_BASE } from "../query/authClient";
import { toast } from "../store/useToastStore";

const WS_URL = API_BASE.replace("http", "ws");

const TOAST_MAP: Record<string, "success" | "warning" | "info" | "error"> = {
  TRADE_EXECUTED: "success",
  PROFIT_TAKE: "success",
  STOP_LOSS: "warning",
  DEPOSIT: "info",
  WITHDRAWAL: "info",
  NEW_FOLLOWER: "info",
  TIER_UPGRADE: "success",
  TIER_DOWNGRADE_STAGED: "warning",
};

export function useRealtimeUpdates() {
  const { publicKey } = useWallet();
  const { authenticated, user } = useAuthStore();
  const queryClient = useQueryClient();
  const userRef = useRef(user);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    if (!publicKey || !authenticated || !user) return;

    let ws: WebSocket | null = null;
    let reconnectTimeout: ReturnType<typeof setTimeout>;
    let destroyed = false;
    let retryCount = 0;
    const MAX_RETRIES = 10;

    const connect = () => {
      if (destroyed) return;

      const fullWsUrl = `${WS_URL}?userId=${user.id}`;
      console.log("🔌 Connecting to WebSocket...", fullWsUrl);

      ws = new WebSocket(fullWsUrl);

      ws.onopen = () => {
        console.log("✅ WebSocket connected");
        retryCount = 0; // reset on successful connection
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          const eventName = parsed?.event;
          const data = parsed?.data;

          if (eventName === "VAULT_SYNCED") {
            console.log("🔔 Vault synced → refreshing queries");

            queryClient.invalidateQueries({ queryKey: ["master-vault"] });
            queryClient.invalidateQueries({ queryKey: ["copier-vaults"] });
          }

          if (eventName === "NEW_NOTIFICATION") {
            console.log("🔔 New notification received:", data?.type);
            queryClient.invalidateQueries({ queryKey: ["notifications"] });

            const toastType = TOAST_MAP[data?.type] || "info";
            toast[toastType](`${data?.title}: ${data?.message}`);
          }

          if (eventName === "NOTIFICATIONS_UPDATED") {
            console.log("🔔 Notifications updated:", data?.type);
            queryClient.invalidateQueries({ queryKey: ["notifications"] });
            toast.info("New copy trading update");
          }
        } catch (err) {
          console.error("❌ Failed to parse WebSocket message:", err);
        }
      };

      ws.onclose = () => {
        if (destroyed) return;

        retryCount++;
        if (retryCount > MAX_RETRIES) {
          console.warn(
            `⚠️ WebSocket max retries (${MAX_RETRIES}) reached. Giving up.`,
          );
          return;
        }

        const delay = Math.min(5000 * retryCount, 30_000);
        console.log(
          `❌ WebSocket closed. Reconnecting in ${delay / 1000}s... (attempt ${retryCount}/${MAX_RETRIES})`,
        );
        reconnectTimeout = setTimeout(connect, delay);
      };

      ws.onerror = (err) => {
        console.error("⚠️ WebSocket error:", err);
        ws?.close();
      };
    };

    connect();

    return () => {
      destroyed = true;

      if (reconnectTimeout) {
        clearTimeout(reconnectTimeout);
      }

      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [publicKey, authenticated, user, queryClient]);
}
