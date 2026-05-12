// backend/src/services/UserService.ts

import type { UserModel } from "@zephyr/db";
import { UserRepository, userRepository } from "./repository/UserRepository";
import { logger } from "@zephyr/core";

const log = logger.child({ module: "UserService" });

/**
 * UserService coordinates user persistence and lookup operations around
 * wallet-based identities. It hides repository details behind higher-level
 * methods for creating, retrieving, and updating users.
 */
class UserService {
  /**
   * Create a new UserService with a backing user repository.
   * The repository is used as the storage layer for all user-related operations.
   */
  constructor(private userRepository: UserRepository) {}

  /**
   * Find a user by wallet address or create one if it does not exist.
   * This ensures there is always a user record backing a given wallet identity.
   */
  public async findOrCreateUser(walletAddress: string, displayName?: string): Promise<UserModel> {
    log.debug(`Attempting to find or create user: ${walletAddress}`);
    const user = await this.userRepository.findOrCreate(walletAddress, displayName);
    log.info(`User ${user.id} (${user.walletAddress}) found or created.`);
    return user;
  }

  /**
   * Get a user by their internal user identifier.
   * Returns null when no user exists for the provided id.
   */
  public async getUserById(userId: string): Promise<UserModel | null> {
    log.debug(`Fetching user by ID: ${userId}`);
    return this.userRepository.findById(userId);
  }

  /**
   * Get a user by their wallet address.
   * This is useful when treating the wallet as the primary identity key.
   */
  public async getUserByWalletAddress(walletAddress: string): Promise<UserModel | null> {
    log.debug(`Fetching user by wallet address: ${walletAddress}`);
    return this.userRepository.findByWalletAddress(walletAddress);
  }

  /**
   * Update the stored refresh token for a user.
   * This is typically used to manage session or authentication lifecycles tied to a user account.
   */
  public async updateUserRefreshToken(
    userId: string,
    refreshToken: string | null,
  ): Promise<UserModel> {
    log.debug(`Updating refresh token for user: ${userId}`);
    const updatedUser = await this.userRepository.updateRefreshToken(userId, refreshToken);
    log.info(`Refresh token updated for user ${userId}.`);
    return updatedUser;
  }

  /**
   * Search for users by display name or wallet address.
   */
  public async searchUsers(query: string, limit: number = 10): Promise<UserModel[]> {
    log.debug(`Searching for users with query: ${query}`);
    return this.userRepository.search(query, limit);
  }
}

export const userService = new UserService(userRepository);
