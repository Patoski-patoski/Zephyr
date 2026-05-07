#!/usr/bin/env bash
set -e

echo "===== Zephyr Program Initialization ====="
echo ""

# Validate we're in the right directory
if [ ! -f "Anchor.toml" ]; then
  echo "❌ Anchor.toml not found. Run this script from the zephyr_program/ directory."
  exit 1
fi

# Auto-load .env if it exists
if [ -f "scripts/.env" ]; then
  set -a
  source scripts/.env
  set +a
fi

# Validate EMERGENCY_ADMIN is set
if [ -z "$EMERGENCY_ADMIN" ]; then
  echo "❌ EMERGENCY_ADMIN is not set in scripts/.env"
  echo ""
  echo "  1. Copy scripts/.env.example to scripts/.env"
  echo "  2. Fill in EMERGENCY_ADMIN=<your_wallet_public_key>"
  echo "  3. Run this script again"
  echo ""
  exit 1
fi

# Check if IDL exists
if [ ! -f "target/idl/zephyr.json" ]; then
  echo "❌ IDL not found. Run 'anchor build' first."
  exit 1
fi

# Extract program ID from IDL (most accurate source)
PROGRAM_ID=$(grep -o '"address":"[^"]*"' target/idl/zephyr.json | head -1 | cut -d'"' -f4)

echo "  Program:  ${PROGRAM_ID}"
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
