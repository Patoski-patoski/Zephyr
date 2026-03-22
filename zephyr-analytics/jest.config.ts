import type { Config } from "jest";

const config: Config = {
  preset: "ts-jest/presets/default-esm",
  testEnvironment: "node",
  extensionsToTreatAsEsm: [".ts"],
  roots: ["<rootDir>/src/tests"],
  testPathIgnorePatterns: ["<rootDir>/src/tests/integration/"],
  clearMocks: true,
  setupFiles: ["<rootDir>/src/tests/setup.ts"],
  transform: {
    "^.+\\.m?[tj]sx?$": [
      "ts-jest",
      {
        useESM: true,
      },
    ],
  },
  moduleNameMapper: {
    "^(\\.*{1,2}/.*)\\.js$": "$1",
  },
  testTimeout: 10_000,
};

export default config;
