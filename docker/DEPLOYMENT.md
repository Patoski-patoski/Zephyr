# Zephyr Deployment Guide (Hetzner CX31)

## Prerequisites

- Docker & Docker Compose installed on VPS
- Domain name pointed to VPS IP
- SSL certificates (Let's Encrypt or custom)

## Quick Start

### 1. Clone and configure

```bash
git clone <your-repo> /opt/zephyr
cd /opt/zephyr

# Create environment file
cp docker/.env.example docker/.env
nano docker/.env  # Fill in your values
```

### 2. Generate SSL certificates

```bash
# Option A: Let's Encrypt (recommended)
sudo apt install certbot
sudo certbot certonly --standalone -d api.yourdomain.com

# Copy certs to nginx directory
sudo cp /etc/letsencrypt/live/api.yourdomain.com/fullchain.pem docker/nginx/ssl/cert.pem
sudo cp /etc/letsencrypt/live/api.yourdomain.com/privkey.pem docker/nginx/ssl/key.pem

# Option B: Self-signed (development only)
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout docker/nginx/ssl/key.pem \
    -out docker/nginx/ssl/cert.pem
```

### 3. Deploy

```bash
./docker/deploy.sh
```

### 4. Run database migrations

```bash
docker compose exec backend npx prisma migrate deploy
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

## Resource Allocation (CX31: 8GB RAM)

| Service | Memory Limit |
| ------- | ------------ |
| PostgreSQL | 2GB |
| Redis | 256MB |
| Backend | 512MB |
| Indexer | 256MB |
| Analytics | 256MB |
| nginx | 64MB |
| **Total** | **~3.5GB** |

## Monitoring

```bash
# Check container stats
docker stats

# Check disk usage
docker system df

# Clean up unused images
docker image prune -a
```

## Backup Strategy

### PostgreSQL

```bash
# Manual backup
docker compose exec postgres pg_dump -U zephyr zephyr > backup_$(date +%Y%m%d).sql

# Automated daily backup (add to crontab)
0 2 * * * docker compose exec -T postgres pg_dump -U zephyr zephyr | gzip > /backups/zephyr_$(date +\%Y\%m\%d).sql.gz
```

### Redis

```bash
# Redis persistence is enabled (appendonly yes)
# Data is stored in docker volume: zephyr_redis_data
```

## Troubleshooting

### Service won't start

```bash
# Check logs
docker compose logs backend

# Check environment variables
docker compose exec backend env

# Check database connection
docker compose exec backend npx prisma studio
```

### Memory issues

```bash
# Check memory usage
docker stats --no-stream

# If PostgreSQL is using too much memory, adjust shared_buffers in docker-compose.yml
```

### SSL issues

```bash
# Test nginx configuration
docker compose exec nginx nginx -t

# Reload nginx
docker compose exec nginx nginx -s reload
```
