import express from "express";
import { searchService } from "../services/SearchService";
import { handleZodError } from "../utils/errors/zodError";
import { searchLimiter } from "../middleware/rateLimiter";
import { z } from "zod";
import sanitizeHtml from "sanitize-html";

const router = express.Router();

/**
 * Helper to sanitize plain text fields (stripping all HTML)
 */
const sanitizeInput = (text: string | undefined | null) => {
  if (!text) return text;
  return sanitizeHtml(text.trim(), {
    allowedTags: [],
    allowedAttributes: {},
  });
};

const searchTraderSchema = z.object({
  query: z.string().min(1),
});

/**
 * GET /api/search/trader
 * Search for a trader by display name or address.
 * Includes Redis tracking for top searches.
 */
router.get("/trader", searchLimiter, async (req, res, next) => {
  try {
    const { query } = searchTraderSchema.parse(req.query);
    const sanitizedQuery = sanitizeInput(query);
    
    if (!sanitizedQuery) {
        return res.status(400).json({ success: false, message: "Invalid search query" });
    }

    const result = await searchService.searchTraders(sanitizedQuery);
    
    if (!result.success) {
      return res.status(404).json(result);
    }
    
    res.json(result);
  } catch (error) {
    if (handleZodError(error, next)) return;
    next(error);
  }
});

/**
 * GET /api/search/trending
 * Get top 10 most searched traders.
 */
router.get("/trending", searchLimiter, async (req, res, next) => {
  try {
    const trending = await searchService.getTrendingSearches();
    res.json({
      success: true,
      trending,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
