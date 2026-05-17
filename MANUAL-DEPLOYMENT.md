# Manual Deployment Guide for SaveVideos.pk

## Problem
Your VPS at `YOUR_SERVER_IP` has an empty web root (`/var/www/html/`), which is why the API is returning 500 errors.

## Solution - Manual Upload Steps

### Step 1: Create Directories on VPS
```bash
ssh ubuntu@YOUR_SERVER_IP
sudo mkdir -p /var/www/html/api
sudo mkdir -p /var/www/html/downloads
sudo mkdir -p /var/log/video_downloader
sudo chown -R www-data:www-data /var/www/html
sudo chown -R www-data:www-data /var/log/video_downloader
exit
```

### Step 2: Upload Files

#### Option A: Using SCP (Recommended)
```bash
cd "D:\Projects\Personal Work\Savevideospk"

# Upload API file
scp api/video-info.php ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/video-info.php /var/www/html/api/"

# Upload Python script
scp download_video.py ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/download_video.py /var/www/html/"

# Upload HTML files
scp index.html ubuntu@YOUR_SERVER_IP:/tmp/
scp home.html ubuntu@YOUR_SERVER_IP:/tmp/
scp youtube-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
scp facebook-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
scp instagram-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
scp tiktok-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
scp twitter-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
scp reddit-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
scp linkedin-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/

# Move files to web root
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/*.html /var/www/html/"
```

#### Option B: Using SFTP
```bash
sftp ubuntu@YOUR_SERVER_IP
cd /tmp
put api/video-info.php
put download_video.py
put *.html
exit

ssh ubuntu@YOUR_SERVER_IP
sudo mv /tmp/video-info.php /var/www/html/api/
sudo mv /tmp/download_video.py /var/www/html/
sudo mv /tmp/*.html /var/www/html/
exit
```

### Step 3: Set Permissions
```bash
ssh ubuntu@YOUR_SERVER_IP
sudo chown -R www-data:www-data /var/www/html
sudo chmod -R 755 /var/www/html
sudo chmod +x /var/www/html/download_video.py
exit
```

### Step 4: Verify Installation
```bash
ssh ubuntu@YOUR_SERVER_IP
ls -la /var/www/html/
ls -la /var/www/html/api/
yt-dlp --version
exit
```

### Step 5: Test API
```bash
curl -X POST https://savevideos.pk/api/video-info.php \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}'
```

## Quick One-Line Deploy (if SSH works)
```bash
cd "D:\Projects\Personal Work\Savevideospk" && bash deploy-to-vps.sh
```

## Troubleshooting

### If SSH keeps disconnecting:
- Wait a few minutes and try again
- Check VPS firewall: `sudo ufw status`
- Check SSH service: `sudo systemctl status ssh`

### If API returns 500:
- Check PHP logs: `tail -50 /var/log/php8.4-fpm.log`
- Check nginx logs: `tail -50 /var/log/nginx/error.log`
- Verify yt-dlp: `yt-dlp --version`

### If yt-dlp not found:
```bash
sudo pip3 install --break-system-packages --upgrade yt-dlp
```

### If permissions issues:
```bash
sudo chown -R www-data:www-data /var/www/html
sudo chmod -R 755 /var/www/html
```

## Files to Upload
- ✅ api/video-info.php
- ✅ download_video.py
- ✅ index.html
- ✅ home.html
- ✅ youtube-downloader.html
- ✅ facebook-downloader.html
- ✅ instagram-downloader.html
- ✅ tiktok-downloader.html
- ✅ twitter-downloader.html
- ✅ reddit-downloader.html
- ✅ linkedin-downloader.html

## Expected Result
After deployment, visiting https://savevideos.pk should show your video downloader interface and the API should work correctly.
