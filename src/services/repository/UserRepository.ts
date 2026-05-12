import { prisma, UserModel } from "@zephyr/db";

/**
 * UserRepository manages persistence and retrieval of user records.
 * It offers simple helpers for identity-based lookups and refresh token updates.
 */
export class UserRepository {
  /**
   * Find an existing user by wallet address or create a new one
   * if none exists. This ensures there is always a user record for a
   * given wallet identity.
   */
  public async findOrCreate(walletAddress: string, displayName?: string): Promise<UserModel> {
    return await prisma.user.upsert({
      where: { walletAddress },
      update: {},
      create: {
        walletAddress,
        displayName: displayName || walletAddress.slice(0, 8),
      },
    });
  }

  /**
   * Find a user by their internal id.
   * Returns null when no user matches the provided identifier.
   */
  public async findById(id: string): Promise<UserModel | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  /**
   * Find a user by wallet address.
   * This treats the wallet as the primary key for locating a user.
   */
  public async findByWalletAddress(walletAddress: string): Promise<UserModel | null> {
    return prisma.user.findUnique({ where: { walletAddress } });
  }

  /**
   * Update the refresh token associated with a user.
   * This is typically used during authentication flows to
   * rotate or clear tokens.
   */
  public async updateRefreshToken(userId: string, refreshToken: string | null): Promise<UserModel> {
    return prisma.user.update({
      where: { id: userId },
      data: { refreshToken },
    });
  }

  /**
   * Search for users by display name or wallet address.
   */
  public async search(query: string, limit: number = 10): Promise<UserModel[]> {
    return prisma.user.findMany({
      where: {
        OR: [
          { displayName: { contains: query, mode: "insensitive" } },
          { walletAddress: { contains: query, mode: "insensitive" } },
        ],
      },
      take: limit,
      orderBy: { createdAt: "desc" },
    });
  }
}

export const userRepository = new UserRepository();
