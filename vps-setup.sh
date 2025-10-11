#!/bin/bash
# VPS Setup Script for Video Downloader
# Run this on your Ubuntu VPS: bash vps-setup.sh

set -e  # Exit on error

echo "=================================="
echo "Video Downloader VPS Setup"
echo "=================================="
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Step 1: Update system
echo -e "${YELLOW}[1/8] Updating system packages...${NC}"
sudo apt update && sudo apt upgrade -y

# Step 2: Install Node.js
echo -e "${YELLOW}[2/8] Installing Node.js 18.x...${NC}"
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt install -y nodejs

# Step 3: Install Python, pip, git, ffmpeg
echo -e "${YELLOW}[3/8] Installing Python, pip, git, and ffmpeg...${NC}"
sudo apt install -y python3 python3-pip git curl ffmpeg

# Step 4: Install yt-dlp
echo -e "${YELLOW}[4/8] Installing yt-dlp...${NC}"
sudo pip3 install --upgrade yt-dlp

# Step 5: Verify installations
echo -e "${YELLOW}[5/8] Verifying installations...${NC}"
echo "Node version: $(node --version)"
echo "NPM version: $(npm --version)"
echo "Python version: $(python3 --version)"
echo "yt-dlp version: $(yt-dlp --version)"

# Step 6: Setup project directory
echo -e "${YELLOW}[6/8] Setting up project directory...${NC}"
PROJECT_DIR="/home/ubuntu/savevideospk"

if [ -d "$PROJECT_DIR" ]; then
    echo "Project directory already exists. Backing up..."
    mv "$PROJECT_DIR" "${PROJECT_DIR}_backup_$(date +%s)"
fi

mkdir -p "$PROJECT_DIR"
cd "$PROJECT_DIR"

# Note: User needs to upload files or clone repo manually
echo -e "${RED}IMPORTANT: Upload your project files to $PROJECT_DIR${NC}"
echo "You can use: scp -r 'D:\\Projects\\Personal Work\\Savevideospk' ubuntu@YOUR_SERVER_IP:/home/ubuntu/"
echo ""
read -p "Press Enter once you've uploaded the files..."

# Step 7: Install npm dependencies
echo -e "${YELLOW}[7/8] Installing npm dependencies...${NC}"
cd "$PROJECT_DIR"
npm install

# Create necessary directories
mkdir -p downloads logs
chmod 755 downloads logs

# Create .env file
echo "NODE_ENV=production" > .env
echo "PORT=3000" >> .env

# Step 8: Install and configure PM2
echo -e "${YELLOW}[8/8] Installing and configuring PM2...${NC}"
sudo npm install -g pm2

# Start application
pm2 start server.js --name "video-downloader"
pm2 save

# Setup startup script
echo -e "${YELLOW}Setting up PM2 to start on boot...${NC}"
sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u ubuntu --hp /home/ubuntu

echo ""
echo -e "${GREEN}=================================="
echo "Setup Complete!"
echo "==================================${NC}"
echo ""
echo "Your application is running at:"
echo "  - http://YOUR_SERVER_IP:3000"
echo ""
echo "Useful commands:"
echo "  pm2 status                    - Check app status"
echo "  pm2 logs video-downloader     - View logs"
echo "  pm2 restart video-downloader  - Restart app"
echo "  pm2 monit                     - Monitor resources"
echo ""
echo -e "${YELLOW}Next steps:${NC}"
echo "1. Run: bash setup-nginx.sh (to setup reverse proxy)"
echo "2. Run: bash setup-firewall.sh (to configure firewall)"
echo ""
