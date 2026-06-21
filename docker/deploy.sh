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
    exit 1
fi

# Docker Compose reads .env in project root for ${VAR} substitution in env_files
cp docker/.env .env

# Export env vars so docker compose run inherits them (safe parser)
while IFS= read -r line; do
  line="${line%"${line##*[![:space:]]}"}"  # trim trailing whitespace
  [[ -z "$line" || "$line" == \#* ]] && continue
  key="${line%%=*}"
  value="${line#*=}"
  export "$key"="$value"
done < .env

echo "Building Docker images..."
docker compose build $BUILD_FLAGS backend
docker compose build $BUILD_FLAGS indexer
docker compose build $BUILD_FLAGS analytics

echo "Starting postgres and redis..."
docker compose up --wait postgres redis

echo "Running database migrations..."
DB_URL="postgresql://${POSTGRES_USER:-zephyr}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB:-zephyr}"
if ! docker compose run --rm -e DATABASE_URL="$DB_URL" backend npx prisma migrate deploy --schema=../packages/zephyr-db/prisma/schema.prisma; then
    echo "Migration failed, rolling back..."
    docker compose down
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
    echo ""
    echo "Rolling back..."
    for s in "${SERVICES[@]}"; do
      prev_tag=$(cat "/tmp/zephyr-${s}-previous-tag" 2>/dev/null || echo "")
      if [ -n "$prev_tag" ]; then
        echo "  Restoring ${s}"
        docker compose up -d --no-deps "$s"
      fi
    done
    rm -f /tmp/zephyr-*-previous-tag
    exit 1
  fi
done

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
echo "  - PostgreSQL: localhost:5432"
echo "  - Redis:      localhost:6379"
