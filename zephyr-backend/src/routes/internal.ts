// zephyr-backend/src/routes/internal.ts
import { Router } from "express";
import { masterVaultService } from "../services/MasterVaultService";
import { copierVaultService } from "../services/CopierVaultService";
import { webSocketService } from "../services/WebSocketService";
import { cachingService } from "../services/RedisCachingService";

const router = Router();

// Internal auth guard
router.use((req, res, next) => {
  if (req.headers["x-internal-key"] !== process.env.INTERNAL_API_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
});

router.post("/vaults/sync/:address", async (req, res, next) => {
  try {
    const { address } = req.params;
    // Try master first, then copier
    try {
      await masterVaultService.syncMasterVaultFromChain(address);
    } catch {
      await copierVaultService.syncCopierVaultFromChain(address);
    }

    // 📣 BROADCAST SYNC EVENT
    // Allows the frontend to refresh the UI immediately when indexing completes
    webSocketService.broadcast("VAULT_SYNCED", { vaultPda: address });

    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /internal/chart/candle
 *
 * Pushed by Indexer when a candle is updated.
 */
router.post("/chart/candle", async (req, res) => {
  const candle = req.body;

  // Only broadcast if there are connected clients
  const clientsCount = webSocketService.getClientCount();
  if (clientsCount > 0) {
    webSocketService.broadcast("CANDLE_UPDATE", candle);
  }

  res.json({ success: true });
});

/**
 * POST /internal/cache/invalidate/trades
 * Triggered by the indexer (or other internal services) to invalidate
 * all trade-related caches so the public API returns fresh trade data.
 */
router.post("/cache/invalidate/trades", async (req, res) => {
  try {
    await cachingService.invalidateTrades();
    // Also invalidate leaderboard when trades change, as metrics depend on them
    await cachingService.deletePattern("leaderboard");
    // Clear ALL master AUM caches to ensure live values on leaderboard
    await cachingService.deletePattern("master:");
    // Broadcast to connected clients so UI can refresh immediately
    webSocketService.broadcast("TRADES_UPDATED", { timestamp: Date.now() });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
});

/**
 * POST /internal/cache/invalidate/leaderboard
 */
router.post("/cache/invalidate/leaderboard", async (req, res) => {
  try {
    await cachingService.deletePattern("leaderboard");
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
});

export default router;
