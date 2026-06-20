#!/bin/bash

set -e

echo "Zephyr Deployment Script (CPX11)"
echo "================================="

if [ ! -f docker/.env ]; then
    echo "Error: docker/.env not found"
    echo "  Copy docker/.env.example to docker/.env and fill in the values"
    exit 1
fi

export $(cat docker/.env | grep -v '^#' | xargs)

echo "Building Docker images..."
docker compose build

echo "Running database migrations..."
docker compose run --rm backend npx prisma migrate deploy

echo "Starting services..."
docker compose up -d

echo ""
echo "Deployment complete!"
echo ""
echo "Services:"
echo "  - Backend:    http://localhost:3001"
echo "  - Indexer:    (internal)"
echo "  - Analytics:  (internal)"
echo "  - Grafana:    http://localhost:3000"
echo "  - Prometheus: http://localhost:9090"
echo "  - PostgreSQL: localhost:5432"
echo "  - Redis:      localhost:6379"
echo ""
echo "View logs: docker compose logs -f"
echo "Stop services: docker compose down"
