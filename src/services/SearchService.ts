import { leaderboardService } from "./LeaderboardService";
import { userService } from "./UserService";
import { cachingService } from "./RedisCachingService";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "SearchService" });

class SearchService {
  /**
   * Search for traders with prefix logic.
   * Initially queries the Leaderboard API, then falls back to general user search.
   */
  public async searchTraders(query: string) {
    log.info(`Searching for trader: ${query}`);

    // 1. Search Leaderboard API (traders with vaults)
    const leaderboardMatches = await leaderboardService.searchTraders(query, 5);
    
    if (leaderboardMatches.length > 0) {
      const match = leaderboardMatches[0];
      const displayName = match.user.displayName || match.user.walletAddress;
      
      // Track in Redis
      await cachingService.incrementTraderSearch(displayName);
      
      return {
        success: true,
        type: "trader",
        data: match.user,
        vaultPda: match.vaultPda,
      };
    }

    // 2. Fallback to general user search
    const userMatches = await userService.searchUsers(query, 5);
    
    if (userMatches.length > 0) {
      const match = userMatches[0];
      const displayName = match.displayName || match.walletAddress;
      
      // Track in Redis
      await cachingService.incrementTraderSearch(displayName);
      
      return {
        success: true,
        type: "user",
        data: {
          walletAddress: match.walletAddress,
          displayName: match.displayName,
          avatar: match.avatar,
        },
      };
    }

    return {
      success: false,
      message: "No trader or user found matching the query.",
    };
  }

  /**
   * Get top 10 most frequent trader searches.
   */
  public async getTrendingSearches() {
    return await cachingService.getTopSearchedTraders();
  }
}

export const searchService = new SearchService();
