#!/usr/bin/env bash
set -e

echo "===== Zephyr Program Initialization ====="
echo ""

# Validate we're in the right directory
if [ ! -f "Anchor.toml" ]; then
  echo "❌ Anchor.toml not found. Run this script from the zephyr_program/ directory."
  exit 1
fi

# Validate EMERGENCY_ADMIN is set
if [ -z "$EMERGENCY_ADMIN" ]; then
  echo "❌ EMERGENCY_ADMIN environment variable is not set."
  echo ""
  echo "  Set it like this:"
  echo "  export EMERGENCY_ADMIN=YourWalletPublicKey"
  echo ""
  exit 1
fi

# Check if IDL exists
if [ ! -f "target/idl/zephyr.json" ]; then
  echo "❌ IDL not found. Run 'anchor build' first."
  exit 1
fi

echo "  Program:  $(grep -m1 'zephyr' Anchor.toml | cut -d'"' -f2)"
echo "  Cluster:  $(grep 'cluster' Anchor.toml | head -1 | cut -d'"' -f2)"
echo "  Wallet:   $(grep 'wallet' Anchor.toml | head -1 | cut -d'"' -f2)"
echo "  Admin:    $EMERGENCY_ADMIN"
echo ""

# Install deps if needed (use --legacy-peer-deps for anchor compatibility)
if [ ! -d "node_modules/@coral-xyz" ]; then
  echo "Installing dependencies..."
  npm install --legacy-peer-deps
  echo ""
fi

echo "Running initialization..."
echo ""
npx tsx scripts/init-program.ts
