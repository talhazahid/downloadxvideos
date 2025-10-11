#!/bin/bash
# Deploy with password authentication
# This script will prompt for password

set -e

VPS_IP="YOUR_SERVER_IP"
VPS_USER="ubuntu"
WEB_ROOT="/var/www/html"
PASSWORD="YOUR_VPS_PASSWORD"

echo "=== Deploying to VPS: $VPS_IP ==="
echo "Note: You will be prompted for password multiple times"
echo "Password: YOUR_VPS_PASSWORD"
echo ""

# Step 1: Create directories
echo "Step 1/7: Creating directories..."
sshpass -p "$PASSWORD" ssh -o StrictHostKeyChecking=no $VPS_USER@$VPS_IP "sudo mkdir -p $WEB_ROOT/api $WEB_ROOT/downloads /var/log/video_downloader && sudo chown -R www-data:www-data $WEB_ROOT /var/log/video_downloader"

# Step 2: Upload API file
echo "Step 2/7: Uploading API file..."
sshpass -p "$PASSWORD" scp -o StrictHostKeyChecking=no api/video-info.php $VPS_USER@$VPS_IP:/tmp/
sshpass -p "$PASSWORD" ssh -o StrictHostKeyChecking=no $VPS_USER@$VPS_IP "sudo mv /tmp/video-info.php $WEB_ROOT/api/ && sudo chown www-data:www-data $WEB_ROOT/api/video-info.php"

# Step 3: Upload Python script
echo "Step 3/7: Uploading Python script..."
sshpass -p "$PASSWORD" scp -o StrictHostKeyChecking=no download_video.py $VPS_USER@$VPS_IP:/tmp/
sshpass -p "$PASSWORD" ssh -o StrictHostKeyChecking=no $VPS_USER@$VPS_IP "sudo mv /tmp/download_video.py $WEB_ROOT/ && sudo chmod +x $WEB_ROOT/download_video.py && sudo chown www-data:www-data $WEB_ROOT/download_video.py"

# Step 4: Upload HTML files
echo "Step 4/7: Uploading HTML files..."
for file in index.html home.html youtube-downloader.html facebook-downloader.html instagram-downloader.html tiktok-downloader.html twitter-downloader.html reddit-downloader.html linkedin-downloader.html; do
    if [ -f "$file" ]; then
        echo "  Uploading $file..."
        sshpass -p "$PASSWORD" scp -o StrictHostKeyChecking=no "$file" $VPS_USER@$VPS_IP:/tmp/
        sshpass -p "$PASSWORD" ssh -o StrictHostKeyChecking=no $VPS_USER@$VPS_IP "sudo mv /tmp/$file $WEB_ROOT/"
    fi
done

# Step 5: Set permissions
echo "Step 5/7: Setting permissions..."
sshpass -p "$PASSWORD" ssh -o StrictHostKeyChecking=no $VPS_USER@$VPS_IP "sudo chown -R www-data:www-data $WEB_ROOT && sudo chmod -R 755 $WEB_ROOT"

# Step 6: Verify
echo "Step 6/7: Verifying installation..."
sshpass -p "$PASSWORD" ssh -o StrictHostKeyChecking=no $VPS_USER@$VPS_IP "ls -la $WEB_ROOT/ && ls -la $WEB_ROOT/api/"

# Step 7: Test yt-dlp
echo "Step 7/7: Checking yt-dlp..."
sshpass -p "$PASSWORD" ssh -o StrictHostKeyChecking=no $VPS_USER@$VPS_IP "yt-dlp --version || echo 'yt-dlp not found'"

echo ""
echo "=== Deployment Complete! ==="
echo "Website: https://savevideos.pk"
echo "API: https://savevideos.pk/api/video-info.php"
