import type { Config } from "jest";

const config: Config = {
  preset: "ts-jest",
  testEnvironment: "node",

  // Only look in the test folder — never accidentally pick up src files
  roots: ["<rootDir>/tests"],

  // Exclude integration tests — Mocha handles those
  testPathIgnorePatterns: ["<rootDir>/tests/integration/"],

  // Reset all mock state between every test
  clearMocks: true,

  // Global test setup (env vars, etc.)
  setupFiles: ["<rootDir>/tests/setup.ts"],

  // Coverage is scoped to the three Week-9 modules only
  collectCoverageFrom: [
    "src/services/AnalyticsAggregationService.ts",
    "src/services/TierService.ts",
    "src/routes/tier.ts",
  ],
  coverageDirectory: "coverage",
  coverageReporters: ["text", "lcov"],

  // ts-jest: use the project tsconfig, skip type-check on test files for speed
  transform: {
    "^.+\\.tsx?$": ["ts-jest", { diagnostics: false }],
  },

  // Timeouts: analytics service does parallel Promise.all — give it room
  testTimeout: 10_000,
};

export default config;
