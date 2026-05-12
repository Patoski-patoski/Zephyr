// zephyr-backend/src/routes/internal.ts
import { Router } from "express";
import { masterVaultService } from "../services/MasterVaultService";
import { copierVaultService } from "../services/CopierVaultService";
import { webSocketService } from "../services/WebSocketService";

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

export default router;
