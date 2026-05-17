#!/bin/bash
# Complete automated deployment script
# This will run all setup steps in sequence

set -e  # Exit on error

echo "========================================="
echo "Video Downloader - Complete VPS Setup"
echo "========================================="
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;36m'
NC='\033[0m'

PROJECT_DIR="/home/ubuntu/savevideospk"

# Step 1: System update
echo -e "${BLUE}[1/9] Updating system packages...${NC}"
sudo apt update -qq && sudo apt upgrade -y -qq

# Step 2: Install Node.js
echo -e "${BLUE}[2/9] Installing Node.js 18.x...${NC}"
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash - >/dev/null 2>&1
sudo apt install -y nodejs -qq

# Step 3: Install dependencies
echo -e "${BLUE}[3/9] Installing Python, Git, FFmpeg...${NC}"
sudo apt install -y python3 python3-pip git curl ffmpeg -qq

# Step 4: Install yt-dlp
echo -e "${BLUE}[4/9] Installing yt-dlp...${NC}"
sudo pip3 install --upgrade yt-dlp -q

# Step 5: Setup project
echo -e "${BLUE}[5/9] Setting up project...${NC}"
cd "$PROJECT_DIR"
npm install --silent

# Create directories
mkdir -p downloads logs
chmod 755 downloads logs

# Create .env
cat > .env <<EOF
NODE_ENV=production
PORT=3000
EOF

# Step 6: Install PM2
echo -e "${BLUE}[6/9] Installing PM2...${NC}"
sudo npm install -g pm2 --silent

# Start app
pm2 delete video-downloader 2>/dev/null || true
pm2 start server.js --name "video-downloader"
pm2 save

# Setup startup
sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u ubuntu --hp /home/ubuntu >/dev/null 2>&1

# Step 7: Setup Nginx
echo -e "${BLUE}[7/9] Configuring Nginx...${NC}"
sudo apt install -y nginx -qq

sudo tee /etc/nginx/sites-available/video-downloader > /dev/null <<'EOF'
server {
    listen 80;
    server_name YOUR_SERVER_IP vps-e1c8290d.vps.ovh.net;

    client_max_body_size 100M;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
EOF

sudo ln -sf /etc/nginx/sites-available/video-downloader /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
sudo systemctl enable nginx

# Step 8: Configure firewall
echo -e "${BLUE}[8/9] Configuring firewall...${NC}"
sudo apt install -y ufw -qq
sudo ufw allow 22/tcp >/dev/null 2>&1
sudo ufw allow 80/tcp >/dev/null 2>&1
sudo ufw allow 443/tcp >/dev/null 2>&1
sudo ufw allow 3000/tcp >/dev/null 2>&1
sudo ufw --force enable

# Step 9: Setup cleanup cron
echo -e "${BLUE}[9/9] Setting up auto-cleanup...${NC}"
(crontab -l 2>/dev/null | grep -v "savevideospk/downloads"; echo "0 * * * * find /home/ubuntu/savevideospk/downloads -type f -mmin +60 -delete") | crontab -

echo ""
echo -e "${GREEN}========================================="
echo "✅ Deployment Complete!"
echo "=========================================${NC}"
echo ""
echo "Your application is live at:"
echo -e "  ${YELLOW}http://YOUR_SERVER_IP${NC}"
echo ""
echo "Useful commands:"
echo "  pm2 status                    - Check app status"
echo "  pm2 logs video-downloader     - View logs"
echo "  pm2 restart video-downloader  - Restart app"
echo "  pm2 monit                     - Monitor resources"
echo ""
echo "Verifying installation..."
node --version | sed 's/^/  Node: /'
npm --version | sed 's/^/  NPM: /'
python3 --version | sed 's/^/  Python: /'
yt-dlp --version | sed 's/^/  yt-dlp: /'
echo ""
echo -e "${GREEN}Testing app...${NC}"
sleep 2
curl -s http://localhost:3000/api/health | python3 -m json.tool 2>/dev/null || echo "App is starting..."
echo ""
echo -e "${YELLOW}Setup completed successfully!${NC}"
