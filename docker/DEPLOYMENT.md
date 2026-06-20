# Zephyr Deployment Guide (Hetzner CPX11)

## Server Specs

- **Plan:** CPX11 (2 vCPU, 2GB RAM, 40GB SSD)
- **OS:** Ubuntu 26.04
- **Open Ports:** 22 (SSH), 80, 443, 3000 (Grafana)

## Prerequisites

- Docker & Docker Compose installed on VPS
- Git installed

## Quick Start

### 1. Clone and configure

```bash
git clone <your-repo> /opt/zephyr
cd /opt/zephyr

cp docker/.env.example docker/.env
nano docker/.env  # Fill in your values
```

### 2. Deploy

```bash
chmod +x docker/deploy.sh
./docker/deploy.sh
```

### 3. Verify

```bash
docker compose ps
docker stats --no-stream
```

## Service Management

```bash
# View logs
docker compose logs -f

# View specific service
docker compose logs -f backend
docker compose logs -f indexer
docker compose logs -f analytics

# Restart a service
docker compose restart backend

# Stop all services
docker compose down

# Update and redeploy
git pull
docker compose build
docker compose up -d
```

## Resource Allocation (CPX11: 2GB RAM)

| Service | Memory Limit | Port |
| ------- | ------------ | ---- |
| PostgreSQL | 256MB | 5432 (local) |
| Redis | 64MB | 6379 (local) |
| Backend | 512MB | 3001 (local) |
| Indexer | 384MB | internal |
| Analytics | 200MB | internal |
| Grafana | 128MB | 3000 (public) |
| Prometheus | 128MB | 9090 (local) |
| **Total** | **~1.66GB** | |

## Monitoring

Grafana is accessible on port 3000. Default credentials:
- Username: `admin`
- Password: set in `docker/.env` as `GRAFANA_PASSWORD`

Prometheus is accessible on localhost:9090.

## Troubleshooting

### Service won't start

```bash
docker compose logs backend
docker compose exec backend env
```

### Memory issues

```bash
docker stats --no-stream

# If hitting memory limits, adjust deploy.resources.limits in docker-compose.yml
# or upgrade to CX31 (4 vCPU, 8GB RAM)
```

### Database issues

```bash
docker compose exec postgres psql -U zephyr -d zephyr
docker compose exec backend npx prisma migrate status
```
