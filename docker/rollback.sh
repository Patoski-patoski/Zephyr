#!/bin/bash

set -e

COMPOSE_FILE="docker-compose.prod.yml"

echo "Zephyr Rollback"
echo "================"

if [ ! -f "$COMPOSE_FILE" ]; then
    echo "Error: $COMPOSE_FILE not found"
    exit 1
fi

echo "Current images:"
echo "  Backend:   $(docker inspect --format='{{.Config.Image}}' zephyr-backend 2>/dev/null || echo 'not running')"
echo "  Indexer:   $(docker inspect --format='{{.Config.Image}}' zephyr-indexer 2>/dev/null || echo 'not running')"
echo "  Analytics: $(docker inspect --format='{{.Config.Image}}' zephyr-analytics 2>/dev/null || echo 'not running')"
echo ""

echo "Available images (sorted by creation time):"
echo "Backend:"
docker images --format "{{.Tag}}\t{{.CreatedAt}}" "ghcr.io/*zephyr-backend*" 2>/dev/null | head -5 || echo "  No images found"
echo ""
echo "Indexer:"
docker images --format "{{.Tag}}\t{{.CreatedAt}}" "ghcr.io/*zephyr-indexer*" 2>/dev/null | head -5 || echo "  No images found"
echo ""
echo "Analytics:"
docker images --format "{{.Tag}}\t{{.CreatedAt}}" "ghcr.io/*zephyr-analytics*" 2>/dev/null | head -5 || echo "  No images found"
echo ""

read -p "Rollback to 'latest' tag? (y/N) " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    sed -i "s|image: .*zephyr-backend:.*|image: ghcr.io/${IMAGE_PREFIX:-lightneeings/zephyr}-backend:latest|g" "$COMPOSE_FILE"
    sed -i "s|image: .*zephyr-indexer:.*|image: ghcr.io/${IMAGE_PREFIX:-lightneeings/zephyr}-indexer:latest|g" "$COMPOSE_FILE"
    sed -i "s|image: .*zephyr-analytics:.*|image: ghcr.io/${IMAGE_PREFIX:-lightneeings/zephyr}-analytics:latest|g" "$COMPOSE_FILE"

    docker compose -f "$COMPOSE_FILE" pull
    docker compose -f "$COMPOSE_FILE" up -d --remove-orphans

    echo "Rolled back to latest!"
fi
