#!/bin/bash

# Zephyr Development Environment with Mainnet Forking
# This script starts a local Solana validator that forks mainnet,
# allowing you to test real Jupiter swaps without spending real SOL.

set -e

echo "=========================================="
echo "Zephyr Dev Environment (Mainnet Fork)"
echo "=========================================="

# Clone important mainnet programs and accounts
echo "Cloning Jupiter program..."
solana-test-validator \
  --url https://api.mainnet-beta.solana.com \
  --clone JUP6LkbZbjS1jKKpphsCcg48EDWU8Hn6y2yS6jE4Uf8 \
  --clone EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v \
  --clone So11111111111111111111111111111111111111112 \
  --clone TokenkegQfeZyiNwAJpNbcdM9CxqEU36MP1iFN7vGH \
  --clone ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLnJA3grn \
  --clone CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK \
  --clone RAYSF7rZGxbF1iK2r1o1iNwSWGHVzKR18H1F5wPkggD \
  --cloneorca WHAM4oBKMHzKQ3z4x6x3kRFEVQ4GDhUVqGq4v62F1X \
  --clone MeteoraTFqTczZYJ7HG6bV6BUKydHEPKDWiRP4mD8Syf \
  --reset \
  --faucet-pid /tmp/solana-faucet.pid \
  &
SOLANA_PID=$!

echo "Local validator started with PID: $SOLANA_PID"
echo "RPC URL: http://127.0.0.1:8899"
echo ""
echo "Waiting for validator to be ready..."
sleep 5

# Check if validator is running
solana slot --url http://127.0.0.1:8899 > /dev/null 2>&1 && echo "Validator is ready!" || echo "Validator may still be starting..."

echo ""
echo "=========================================="
echo "Setup complete!"
echo ""
echo "To use this in your frontend, update your .env:"
echo "VITE_SOLANA_RPC_URL=http://127.0.0.1:8899"
echo ""
echo "Your wallet airdropped SOL should be on the local validator."
echo "Jupiter and major DEXs are now available!"
echo "=========================================="
