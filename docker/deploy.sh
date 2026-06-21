#!/bin/bash

set -e

cd "$(dirname "$0")/.."

COMPOSE_FILE="docker-compose.yml"
ENV_FILE="docker/.env"
HEALTH_TIMEOUT=60
HEALTH_INTERVAL=5
SERVICES=("backend" "indexer" "analytics")
declare -A HEALTH_PORTS=([backend]=3001 [indexer]=3005 [analytics]=3002)

echo "Zephyr Deployment Script"
echo "========================"

if [ ! -f "$ENV_FILE" ]; then
    echo "Error: $ENV_FILE not found"
    echo "  Copy docker/.env.example to docker/.env and fill in the values"
    exit 1
fi

# Save current image tags for rollback
echo "Saving current image state for rollback..."
for svc in "${SERVICES[@]}"; do
  docker inspect --format='{{.Config.Image}}' "zephyr-${svc}" 2>/dev/null > "/tmp/zephyr-${svc}-previous-tag" || true
done

echo "Building Docker images..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" build

echo "Starting postgres and redis..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d postgres redis
echo "Waiting for infra to be healthy..."
sleep 10

echo "Running database migrations..."
if ! docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" run --rm backend npx prisma migrate deploy --schema=../packages/zephyr-db/prisma/schema.prisma; then
    echo "Migration failed, rolling back..."
    docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" down
    for svc in "${SERVICES[@]}"; do
      prev_tag=$(cat "/tmp/zephyr-${svc}-previous-tag" 2>/dev/null || echo "")
      if [ -n "$prev_tag" ]; then
        docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --no-deps "$svc" 2>/dev/null || true
      fi
    done
    exit 1
fi

echo "Starting all services..."
docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --remove-orphans

# Health check each service
echo ""
echo "Running health checks..."
for svc in "${SERVICES[@]}"; do
  port=${HEALTH_PORTS[$svc]}
  echo -n "  ${svc} (port ${port}): "

  elapsed=0
  healthy=false
  while [ $elapsed -lt $HEALTH_TIMEOUT ]; do
    sleep $HEALTH_INTERVAL
    elapsed=$((elapsed + HEALTH_INTERVAL))

    if wget -qO- "http://127.0.0.1:${port}/health" > /dev/null 2>&1; then
      echo "healthy (${elapsed}s)"
      healthy=true
      break
    fi
  done

  if [ "$healthy" = false ]; then
    echo "FAILED after ${HEALTH_TIMEOUT}s"
    echo ""
    echo "Rolling back..."
    for s in "${SERVICES[@]}"; do
      prev_tag=$(cat "/tmp/zephyr-${s}-previous-tag" 2>/dev/null || echo "")
      if [ -n "$prev_tag" ]; then
        echo "  Restoring ${s}"
        docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" up -d --no-deps "$s"
      fi
    done
    rm -f /tmp/zephyr-*-previous-tag
    exit 1
  fi
done

# Cleanup
rm -f /tmp/zephyr-*-previous-tag
docker image prune -f

echo ""
echo "Deployment complete!"
echo ""
echo "Services:"
echo "  - Backend:    http://localhost:3001"
echo "  - Indexer:    http://localhost:3005"
echo "  - Analytics:  http://localhost:3002"
echo "  - Grafana:    http://localhost:3000"
echo "  - Prometheus: http://localhost:9090"
echo "  - PostgreSQL: localhost:5432"
echo "  - Redis:      localhost:6379"
echo ""
echo "View logs: docker compose logs -f"
echo "Stop services: docker compose down"
