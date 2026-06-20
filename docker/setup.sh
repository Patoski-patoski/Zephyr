#!/bin/bash

set -e

echo "Zephyr Server Setup (Ubuntu 26.04)"
echo "==================================="

if [ "$(id -u)" -ne 0 ]; then
    echo "Error: Run as root (sudo ./setup.sh)"
    exit 1
fi

echo "Updating system packages..."
apt update && apt upgrade -y

echo "Installing dependencies..."
apt install -y curl git ufw

echo "Installing Docker..."
curl -fsSL https://get.docker.com | sh

echo "Installing Docker Compose plugin..."
apt install -y docker-compose-plugin

echo "Verifying Docker installation..."
docker --version
docker compose version

echo "Enabling Docker to start on boot..."
systemctl enable docker
systemctl start docker

echo "Configuring firewall..."
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 3000/tcp
ufw --force enable

echo "Creating deployment directory..."
mkdir -p /opt/zephyr

echo ""
echo "Setup complete!"
echo ""
echo "Next steps:"
echo "  1. Clone your repo:"
echo "     cd /opt && git clone <your-repo-url> zephyr"
echo ""
echo "  2. Configure environment:"
echo "     cd /opt/zephyr"
echo "     cp docker/.env.example docker/.env"
echo "     nano docker/.env"
echo ""
echo "  3. Deploy:"
echo "     chmod +x docker/deploy.sh"
echo "     ./docker/deploy.sh"
