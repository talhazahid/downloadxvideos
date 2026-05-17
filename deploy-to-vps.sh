#!/bin/bash

# Deploy video downloader to VPS
# Usage: bash deploy-to-vps.sh

set -e

VPS_IP="YOUR_SERVER_IP"
VPS_USER="ubuntu"
WEB_ROOT="/var/www/html"

echo "=== Deploying to VPS: $VPS_IP ==="

# Create necessary directories
echo "Creating directories..."
ssh $VPS_USER@$VPS_IP "sudo mkdir -p $WEB_ROOT/api && sudo chown -R www-data:www-data $WEB_ROOT"

# Upload API file
echo "Uploading api/video-info.php..."
scp api/video-info.php $VPS_USER@$VPS_IP:/tmp/
ssh $VPS_USER@$VPS_IP "sudo mv /tmp/video-info.php $WEB_ROOT/api/ && sudo chown www-data:www-data $WEB_ROOT/api/video-info.php"

# Upload Python script
echo "Uploading download_video.py..."
scp download_video.py $VPS_USER@$VPS_IP:/tmp/
ssh $VPS_USER@$VPS_IP "sudo mv /tmp/download_video.py $WEB_ROOT/ && sudo chmod +x $WEB_ROOT/download_video.py && sudo chown www-data:www-data $WEB_ROOT/download_video.py"

# Upload HTML files
echo "Uploading HTML files..."
for file in index.html home.html youtube-downloader.html facebook-downloader.html instagram-downloader.html tiktok-downloader.html twitter-downloader.html reddit-downloader.html linkedin-downloader.html; do
    if [ -f "$file" ]; then
        echo "  - $file"
        scp "$file" $VPS_USER@$VPS_IP:/tmp/
        ssh $VPS_USER@$VPS_IP "sudo mv /tmp/$file $WEB_ROOT/ && sudo chown www-data:www-data $WEB_ROOT/$file"
    fi
done

# Create downloads directory
echo "Creating downloads directory..."
ssh $VPS_USER@$VPS_IP "sudo mkdir -p $WEB_ROOT/downloads && sudo chown -R www-data:www-data $WEB_ROOT/downloads && sudo chmod 755 $WEB_ROOT/downloads"

# Create log directory
echo "Creating log directory..."
ssh $VPS_USER@$VPS_IP "sudo mkdir -p /var/log/video_downloader && sudo chown -R www-data:www-data /var/log/video_downloader"

# Set permissions
echo "Setting permissions..."
ssh $VPS_USER@$VPS_IP "sudo chown -R www-data:www-data $WEB_ROOT && sudo chmod -R 755 $WEB_ROOT"

# Test yt-dlp
echo "Testing yt-dlp installation..."
ssh $VPS_USER@$VPS_IP "yt-dlp --version || echo 'yt-dlp not found - install with: sudo pip3 install --break-system-packages --upgrade yt-dlp'"

echo ""
echo "=== Deployment Complete! ==="
echo "Website URL: https://savevideos.pk"
echo "API Endpoint: https://savevideos.pk/api/video-info.php"
echo ""
echo "Next steps:"
echo "1. Test the API: curl -X POST https://savevideos.pk/api/video-info.php -H 'Content-Type: application/json' -d '{\"url\":\"https://www.youtube.com/watch?v=dQw4w9WgXcQ\"}'"
echo "2. Check nginx config if needed"
echo "3. Restart nginx: ssh ubuntu@$VPS_IP 'sudo systemctl restart nginx'"
