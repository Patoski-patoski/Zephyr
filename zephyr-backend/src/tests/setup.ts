// backend/tests/setup.ts

process.env.JWT_SECRET = "test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret";
process.env.PROGRAM_ID = "54FFNwwXRGRHK2mVCuYEUNVzdW2kkTPGWUafG9NbjWGu";
process.env.DATABASE_URL =
  "postgresql://zephyr:zephyr4Christ@localhost:5432/zephyr_test?schema=public";
process.env.EXECUTOR_PRIVATE_KEY =
  "ynCgZPjveFSLeQCPeSeh1GcQvLuCD5z8xK9Ha9ZBHUeSJDnsWY19nVT9viBnX5S1KadxjeMkSGe3fbepZQRPo1u";

// Prevent Redis client from connecting and logging during tests
jest.mock("../config/redis", () => ({
  redisClient: {
    on: jest.fn(),
    status: "end",
    connect: jest.fn(),
  },
  connectRedis: jest.fn(),
}));
