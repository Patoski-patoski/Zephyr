// backend/tests/services/UserService.test.ts

import { userService } from "../../services/UserService";
import { userRepository } from "../../services/repository/UserRepository";

// ─── Mocks ────────────────────────────────────────────────────────────────────

jest.mock("@zephyr/core", () => {
  const actual = jest.requireActual("@zephyr/core");
  return {
    ...actual,
    logger: {
      child: () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }),
    },
  };
});

jest.mock("../../services/repository/UserRepository", () => ({
  userRepository: {
    findOrCreate: jest.fn(),
    findById: jest.fn(),
    findByWalletAddress: jest.fn(),
    updateRefreshToken: jest.fn(),
  },
}));

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("UserService", () => {
  const MOCK_WALLET = "7v54NWdBtkjuAFJrLGsS2SXnuk8nKam81mZJeeYxVFi9";
  const MOCK_USER = { id: "user-1", walletAddress: MOCK_WALLET, displayName: "Test User" };

  describe("findOrCreateUser", () => {
    it("calls userRepository.findOrCreate", async () => {
      (userRepository.findOrCreate as jest.Mock).mockResolvedValue(MOCK_USER);

      const result = await userService.findOrCreateUser(MOCK_WALLET, "Test User");

      expect(userRepository.findOrCreate).toHaveBeenCalledWith(MOCK_WALLET, "Test User");
      expect(result).toEqual(MOCK_USER);
    });
  });

  describe("getUserByWalletAddress", () => {
    it("calls userRepository.findByWalletAddress", async () => {
      (userRepository.findByWalletAddress as jest.Mock).mockResolvedValue(MOCK_USER);

      const result = await userService.getUserByWalletAddress(MOCK_WALLET);

      expect(userRepository.findByWalletAddress).toHaveBeenCalledWith(MOCK_WALLET);
      expect(result).toEqual(MOCK_USER);
    });
  });
});
