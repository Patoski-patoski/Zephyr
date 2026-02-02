import { prisma } from "../../database/client";
import { Prisma } from "../../generated/prisma/client";

export class UserRepository {
  public async findOrCreate(walletAddress: string, displayName?: string): Promise<Prisma.UserModel> {
    const user = await prisma.user.upsert({
      where: { walletAddress },
      update: {},
      create: {
        walletAddress,
        displayName: displayName || `User_${walletAddress.slice(0, 5)}`,
      },
    });
    return user;
  }

  public async findById(id: string): Promise<Prisma.UserModel | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  public async findByWalletAddress(walletAddress: string): Promise<Prisma.UserModel | null> {
    return prisma.user.findUnique({ where: { walletAddress } });
  }

  public async updateRefreshToken(userId: string, refreshToken: string | null): Promise<Prisma.UserModel> {
    return prisma.user.update({
      where: { id: userId },
      data: { refreshToken },
    });
  }
}

export const userRepository = new UserRepository();
