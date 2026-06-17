#!/bin/bash

set -e

echo "📊 Setting up Zephyr Monitoring Stack"
echo "======================================"

# Check if main stack is running
if ! docker compose ps | grep -q "zephyr-backend"; then
    echo "❌ Error: Main Zephyr stack not running"
    echo "   Run ./docker/deploy.sh first"
    exit 1
fi

# Create monitoring network if not exists
docker network create zephyr-network 2>/dev/null || true

echo "🚀 Starting monitoring stack..."
docker compose -f docker-compose.monitoring.yml up -d

echo ""
echo "✅ Monitoring stack deployed!"
echo ""
echo "Services:"
echo "  - Prometheus:   http://localhost:9090"
echo "  - Grafana:      http://localhost:3003"
echo "  - Loki:         http://localhost:3100"
echo ""
echo "Grafana credentials:"
echo "  - Username: admin"
echo "  - Password: \${GRAFANA_PASSWORD:-admin}"
echo ""
echo "Dashboards available:"
echo "  - Zephyr Overview (auto-provisioned)"
