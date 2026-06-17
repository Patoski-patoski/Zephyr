#!/bin/bash

set -e

echo "🚀 Zephyr Deployment Script"
echo "=========================="

# Check if .env exists
if [ ! -f docker/.env ]; then
    echo "❌ Error: docker/.env not found"
    echo "   Copy docker/.env.example to docker/.env and fill in the values"
    exit 1
fi

# Load environment variables
export $(cat docker/.env | grep -v '^#' | xargs)

echo "📦 Building Docker images..."
docker compose build

echo "🗄️  Running database migrations..."
docker compose run --rm backend npx prisma migrate deploy || true

echo "🚀 Starting services..."
docker compose up -d

echo ""
echo "✅ Core deployment complete!"
echo ""
echo "Core Services:"
echo "  - Backend:   http://localhost:3000"
echo "  - Indexer:   http://localhost:3001"
echo "  - Analytics: http://localhost:3002"
echo "  - PostgreSQL: localhost:5432"
echo "  - Redis:      localhost:6379"
echo ""

# Ask about monitoring
read -p "📊 Deploy monitoring stack? (y/N) " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    bash docker/monitoring/setup-monitoring.sh
fi

# Ask about backups
read -p "⏰ Setup automated backups? (y/N) " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    bash docker/backups/scripts/setup-cron.sh
fi

echo ""
echo "🎉 Deployment complete!"
echo ""
echo "View logs: docker compose logs -f"
echo "Stop services: docker compose down"
echo "Run backup now: ./docker/backups/scripts/backup-all.sh"
