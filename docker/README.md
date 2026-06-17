# Zephyr Docker Deployment

Complete Docker setup for deploying Zephyr to a VPS (Hetzner CX31 recommended).

## Quick Start

```bash
# 1. Clone and configure
git clone <your-repo> /opt/zephyr
cd /opt/zephyr

# 2. Create environment file
cp docker/.env.example docker/.env
nano docker/.env  # Fill in your values

# 3. Deploy
./docker/deploy.sh
```

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                      nginx (80/443)                      │
│                   TLS termination, rate limiting         │
└─────────────────────────┬───────────────────────────────┘
                          │
        ┌─────────────────┼─────────────────┐
        │                 │                 │
┌───────▼───────┐ ┌───────▼───────┐ ┌───────▼───────┐
│   Backend     │ │   Indexer     │ │  Analytics    │
│   (3000)      │ │   (3001)      │ │  (3002)       │
└───────┬───────┘ └───────┬───────┘ └───────┬───────┘
        │                 │                 │
        └─────────────────┼─────────────────┘
                          │
              ┌───────────┴───────────┐
              │                       │
      ┌───────▼───────┐       ┌───────▼───────┐
      │  PostgreSQL   │       │     Redis     │
      │  (5432)       │       │    (6379)     │
      └───────────────┘       └───────────────┘
```

## Services

| Service | Port | Description |
|---------|------|-------------|
| nginx | 80, 443 | Reverse proxy, TLS, rate limiting |
| backend | 3000 | REST API server |
| indexer | 3001 | Blockchain event listener |
| analytics | 3002 | Metrics aggregation |
| PostgreSQL | 5432 | Primary database |
| Redis | 6379 | Caching, job queues |

## Monitoring Stack (Optional)

```bash
# Deploy monitoring
docker compose -f docker-compose.monitoring.yml up -d

# Access:
# - Grafana: http://localhost:3003
# - Prometheus: http://localhost:9090
```

## Backup Strategy

```bash
# Manual backup
./docker/backups/scripts/backup-all.sh

# List backups
./docker/backups/scripts/list-backups.sh

# Restore PostgreSQL
./docker/backups/scripts/restore-postgres.sh /opt/zephyr/backups/postgres/zephyr_20240101_020000.sql.gz
```

Automated backups run daily at 2 AM via cron.

## Resource Allocation (CX31: 8GB RAM)

| Service | Memory |
|---------|--------|
| PostgreSQL | 2GB |
| Redis | 256MB |
| Backend | 512MB |
| Indexer | 256MB |
| Analytics | 256MB |
| nginx | 64MB |
| Prometheus | 256MB |
| Grafana | 256MB |
| **Total** | **~4.5GB** |

## Common Commands

```bash
# View logs
docker compose logs -f

# Restart a service
docker compose restart backend

# Stop all services
docker compose down

# Update and redeploy
git pull
docker compose build
docker compose up -d

# Check container stats
docker stats

# Clean up unused images
docker image prune -a
```

## Troubleshooting

### Service won't start

```bash
# Check logs
docker compose logs backend

# Check environment
docker compose exec backend env

# Check database connection
docker compose exec backend npx prisma studio
```

### Memory issues

```bash
# Check memory usage
docker stats --no-stream

# Adjust limits in docker-compose.yml
```

### SSL issues

```bash
# Test nginx config
docker compose exec nginx nginx -t

# Reload nginx
docker compose exec nginx nginx -s reload
```
