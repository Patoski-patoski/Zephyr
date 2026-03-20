import type { Config } from "jest";

const config: Config = {
  preset: "ts-jest/presets/default-esm",
  testEnvironment: "node",

  // Tell Jest to handle .ts files as ESM
  extensionsToTreatAsEsm: [".ts"],

  // Only look in the test folder — never accidentally pick up src files
  roots: ["<rootDir>/src/tests"],

  // Exclude integration tests — Mocha handles those
  testPathIgnorePatterns: ["<rootDir>/src/tests/integration/"],

  // Reset all mock state between every test
  clearMocks: true,

  // Global test setup (env vars, etc.)
  setupFiles: ["<rootDir>/src/tests/setup.ts"],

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
    // '^.+\\.tsx?$' to process js/ts with `ts-jest`
    // '^.+\\.m?[tj]sx?$' to process js/ts/mjs/mts with `ts-jest`
    "^.+\\.m?[tj]sx?$": [
      "ts-jest",
      {
        useESM: true,
      },
    ],
  },

  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
  },

  // Timeouts: analytics service does parallel Promise.all — give it room
  testTimeout: 10_000,
};

export default config;
