#!/bin/bash

set -e

cd "$(dirname "$0")/.."

HEALTH_TIMEOUT=60
HEALTH_INTERVAL=5
SERVICES=("backend" "indexer" "analytics")
declare -A HEALTH_PORTS=([backend]=3001 [indexer]=3005 [analytics]=3002)
BUILD_FLAGS=""

for arg in "$@"; do
  case $arg in
    --no-cache)
      BUILD_FLAGS="--no-cache"
      ;;
  esac
done

echo "Zephyr Deployment Script"
echo "========================"

if [ ! -f docker/.env ]; then
    echo "Error: docker/.env not found"
    echo "  Copy docker/.env.example to docker/.env and fill in the values"
    exit 1
fi

# Export env vars so Docker Compose can resolve ${VAR} in env files
while IFS= read -r line; do
  [[ -z "$line" || "$line" == \#* ]] && continue
  key="${line%%=*}"
  value="${line#*=}"
  export "$key"="$value"
done < docker/.env

echo "Building Docker images..."
docker compose build $BUILD_FLAGS

echo "Starting postgres and redis..."
docker compose up --wait postgres redis

echo "Running database migrations..."
DB_URL="postgresql://${POSTGRES_USER:-zephyr}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB:-zephyr_postgres}?sslmode=disable"
if ! docker compose run --rm -e DATABASE_URL="$DB_URL" backend npx prisma migrate deploy; then
    echo "Migration failed!"
    exit 1
fi

echo "Starting all services..."
docker compose up -d --remove-orphans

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
    exit 1
  fi
done

docker image prune -f

echo ""
echo "Deployment complete!"
echo ""
echo "Services:"
echo "  - Backend:    http://localhost:3001"
echo "  - Indexer:    http://localhost:3005"
echo "  - Analytics:  http://localhost:3002"
echo "  - Grafana:    http://localhost:3000"
echo "  - PostgreSQL: localhost:5432"
echo "  - Redis:      localhost:6379"
echo ""
echo "  API: https://api.zephyrlabs.gg"
