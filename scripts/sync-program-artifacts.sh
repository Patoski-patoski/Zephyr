#!/bin/bash
set -e

PROGRAM_REPO="../zephyr_program"  # adjust path to where you cloned it
PACKAGE_DIR="../packages/zephyr-program/src"
TEST_DIR="../zephyr-program-tests"

echo "Syncing IDL and types from program repo..."

cp "$PROGRAM_REPO/target/idl/zephyr.json" "$PACKAGE_DIR/idl/zephyr.json"
cp "$PROGRAM_REPO/target/types/zephyr.ts" "$PACKAGE_DIR/types/zephyr.ts"
CP -r "$PROGRAM_REPO/target" $TEST_DIR

echo "Rebuilding @zephyr/program..."
npm run program:build

echo "Done. Backend will pick up new types on next build."