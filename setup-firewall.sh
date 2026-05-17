#!/bin/bash
# Firewall Setup Script

set -e

echo "Configuring UFW firewall..."

# Install UFW
sudo apt install -y ufw

# Configure firewall rules
sudo ufw allow 22/tcp    # SSH
sudo ufw allow 80/tcp    # HTTP
sudo ufw allow 443/tcp   # HTTPS
sudo ufw allow 3000/tcp  # Node.js app

# Enable firewall
sudo ufw --force enable

# Show status
sudo ufw status verbose

echo "Firewall configured successfully!"
