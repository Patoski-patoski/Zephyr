// zephyr-backend/src/routes/internal.ts
import { Router } from "express";
import { masterVaultService } from "../services/MasterVaultService";
import { copierVaultService } from "../services/CopierVaultService";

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
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

export default router;
