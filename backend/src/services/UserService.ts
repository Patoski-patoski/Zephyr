// backend/src/services/UserService.ts

import { UserModel } from "../generated/prisma/models";
import { UserRepository, userRepository } from "./repository/UserRepository";
import logger from "../config/logger";

const log = logger.child({ module: 'UserService' });

class UserService {
  constructor(private userRepository: UserRepository) {}

  public async findOrCreateUser(walletAddress: string, displayName?: string): Promise<UserModel> {
    log.debug(`Attempting to find or create user: ${walletAddress}`);
    const user = await this.userRepository.findOrCreate(walletAddress, displayName);
    log.info(`User ${user.id} (${user.walletAddress}) found or created.`);
    return user;
  }

  public async getUserById(userId: string): Promise<UserModel | null> {
    log.debug(`Fetching user by ID: ${userId}`);
    return this.userRepository.findById(userId);
  }

  public async getUserByWalletAddress(walletAddress: string): Promise<UserModel | null> {
    log.debug(`Fetching user by wallet address: ${walletAddress}`);
    return this.userRepository.findByWalletAddress(walletAddress);
  }

  public async updateUserRefreshToken(userId: string, refreshToken: string | null): Promise<UserModel> {
    log.debug(`Updating refresh token for user: ${userId}`);
    const updatedUser = await this.userRepository.updateRefreshToken(userId, refreshToken);
    log.info(`Refresh token updated for user ${userId}.`);
    return updatedUser;
  }
}

export const userService = new UserService(userRepository);
