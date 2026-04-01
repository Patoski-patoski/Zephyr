import { useEffect } from 'react';
import { useUserVaults } from '../../features/master/useUserVaults';
import { useWallet } from '@solana/wallet-adapter-react';

// Use the same API_BASE but with ws:// protocol
import { API_BASE } from '../query/authClient';

const WS_URL = API_BASE.replace('http', 'ws');

/**
 * useRealtimeUpdates connects to the backend WebSocket and listens for
 * events like VAULT_SYNCED to trigger data refreshes.
 */
export function useRealtimeUpdates() {
  const { refetchAll, masterVault, copierVaults } = useUserVaults();
  const { publicKey } = useWallet();

  useEffect(() => {
    if (!publicKey) return;

    let ws: WebSocket | null = null;
    let reconnectTimeout: ReturnType<typeof setTimeout>;

    const connect = () => {
      console.log('🔌 Connecting to WebSocket for real-time updates...', WS_URL);
      ws = new WebSocket(WS_URL);

      ws.onopen = () => {
        console.log('✅ Connected to Zephyr WebSocket');
      };

      ws.onmessage = (event) => {
        try {
          const { event: eventName, data } = JSON.parse(event.data);
          
          if (eventName === 'VAULT_SYNCED') {
            const syncedPda = data.vaultPda;
            
            // Check if this vault belongs to the current user
            const isUserVault = 
              masterVault?.vaultPda === syncedPda || 
              copierVaults?.some(v => v.vaultPda === syncedPda);

            if (isUserVault) {
              console.log('🔔 User vault synced, refetching data...', syncedPda);
              refetchAll();
            }
          }
        } catch (err) {
          console.error('Failed to parse WebSocket message', err);
        }
      };

      ws.onclose = () => {
        console.log('❌ WebSocket connection closed. Reconnecting in 5s...');
        reconnectTimeout = setTimeout(connect, 5000);
      };

      ws.onerror = (err) => {
        console.error('WebSocket error:', err);
        ws?.close();
      };
    };

    connect();

    return () => {
      if (ws) {
        ws.onclose = null; // Prevent reconnection
        ws.close();
      }
      clearTimeout(reconnectTimeout);
    };
  }, [publicKey, masterVault?.vaultPda, copierVaults, refetchAll]);
}
