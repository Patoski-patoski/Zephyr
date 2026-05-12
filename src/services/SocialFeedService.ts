import { prisma } from "@zephyr/db";
import { logger } from "@zephyr/core";
import sanitizeHtml from "sanitize-html";

const log = logger.child({ module: "SocialFeedService" });

/**
 * SocialFeedService handles the creation and retrieval of social posts.
 * It enforces a business rule that only users with a vault (Master or Copier)
 * can post to the feed.
 */
class SocialFeedService {
  /**
   * Checks if a user is eligible to post to the social feed.
   * Eligibility is defined as owning at least one vault (Master or Copier).
   */
  async canPost(userId: string): Promise<boolean> {
    log.debug(`Checking posting eligibility for user: ${userId}`);
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        masterExecutionVault: { select: { id: true } },
        copierVaults: { take: 1, select: { id: true } }
      }
    });
    
    if (!user) return false;

    const isEligible = !!(user.masterExecutionVault || user.copierVaults.length > 0);
    log.debug(`User ${userId} eligibility: ${isEligible}`);
    return isEligible;
  }

  /**
   * Creates a new social post for a user.
   * Throws an error if the user is not eligible to post.
   */
  async createPost(userId: string, content: string) {
    log.info(`Creating post for user: ${userId}`);
    
    const canUserPost = await this.canPost(userId);
    if (!canUserPost) {
      log.warn(`Unauthorized post attempt by user: ${userId}`);
      throw new Error("You must own a vault (Master or Copier) to post in the social feed.");
    }

    // Basic content validation
    if (!content || content.trim().length === 0) {
      throw new Error("Post content cannot be empty.");
    }

    // Security: Sanitize input by stripping ALL HTML tags
    const sanitizedContent = sanitizeHtml(content.trim(), {
      allowedTags: [],
      allowedAttributes: {},
    });

    if (sanitizedContent.length === 0 && content.trim().length > 0) {
      throw new Error("Invalid post content.");
    }

    if (sanitizedContent.length > 500) {
      throw new Error("Post content exceeds the 500 character limit.");
    }

    const post = await prisma.socialPost.create({
      data: {
        userId,
        content: sanitizedContent,
      },
      include: {
        user: {
          select: {
            id: true,
            walletAddress: true,
            displayName: true,
            username: true,
            avatar: true,
          }
        }
      }
    });

    log.info(`Post created: ${post.id}`);
    return post;
  }

  /**
   * Retrieves a paginated list of social posts, ordered by latest first.
   */
  async getFeed(page: number = 1, limit: number = 20) {
    const skip = (page - 1) * limit;
    log.debug(`Fetching feed: page ${page}, limit ${limit}`);

    const posts = await prisma.socialPost.findMany({
      skip,
      take: limit,
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        user: {
          select: {
            id: true,
            walletAddress: true,
            displayName: true,
            username: true,
            avatar: true,
          }
        }
      }
    });

    return posts;
  }
}

export const socialFeedService = new SocialFeedService();
