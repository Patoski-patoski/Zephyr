#!/bin/bash
set -e

PROGRAM_REPO="zephyr_program"  # Adjusted for monorepo root
PACKAGE_DIR="packages/zephyr-program/src"
TEST_DIR="zephyr-program-tests"
BACKEND_DIR="zephyr-backend/src/target"
FRONTEND_DIR="zephyr-web/src/idl"

echo "Syncing IDL and types from program repo..."

# Ensure target directories exist
mkdir -p "$PACKAGE_DIR/idl" "$PACKAGE_DIR/types"
mkdir -p "$BACKEND_DIR/idl" "$BACKEND_DIR/types"
mkdir -p "$FRONTEND_DIR"

cp "$PROGRAM_REPO/target/idl/zephyr.json" "$PACKAGE_DIR/idl/zephyr.json"
cp "$PROGRAM_REPO/target/types/zephyr.ts" "$PACKAGE_DIR/types/zephyr.ts"

# Fix the test directory sync - copying target folder
cp -r "$PROGRAM_REPO/target" "$TEST_DIR/"

cp "$PROGRAM_REPO/target/idl/zephyr.json" "$BACKEND_DIR/idl/zephyr.json"
cp "$PROGRAM_REPO/target/types/zephyr.ts" "$BACKEND_DIR/types/zephyr.ts"

cp "$PROGRAM_REPO/target/idl/zephyr.json" "$FRONTEND_DIR/zephyr.json"
cp "$PROGRAM_REPO/target/types/zephyr.ts" "$FRONTEND_DIR/zephyr.ts"

echo "Rebuilding @zephyr/program..."
npm run program:build

echo "Done. Backend will pick up new types on next build."
