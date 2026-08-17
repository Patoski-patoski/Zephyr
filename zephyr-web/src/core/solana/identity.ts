// ── Device ID ───────────────────────────────────────────────────────────────
// We generate a random UUID on first visit and store it in localStorage.
// This allows the backend to rate-limit unconnected users individually even
// if they share an IP (e.g. CGNAT).

const DEVICE_ID_KEY = "zephyr_device_id";

export function getDeviceId(): string {
  if (typeof window === "undefined") return "unknown-device";
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15);
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

// ── Active Wallet ───────────────────────────────────────────────────────────
// We track the active wallet address globally so our shared Connection instance
// can dynamically inject it into HTTP headers without needing React Context.

let currentWalletAddress: string | null = null;

export function setCurrentWalletAddress(address: string | null) {
  currentWalletAddress = address;
}

export function getCurrentWalletAddress(): string | null {
  return currentWalletAddress;
}
