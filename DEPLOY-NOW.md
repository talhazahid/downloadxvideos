# Deploy SaveVideos.pk - Quick Start Guide

## Current Issue
Your VPS SSH port (22) is temporarily not responding, likely due to rate limiting or firewall rules after multiple connection attempts.

## Wait 5-10 Minutes, Then Run These Commands

### Option 1: Automated Deployment (Easiest)
Open **PowerShell** or **Git Bash** and run:

```bash
cd "D:\Projects\Personal Work\Savevideospk"
bash deploy-to-vps.sh
```

### Option 2: Manual Step-by-Step (If automated fails)

#### Step 1: Test SSH Connection
```bash
ssh ubuntu@YOUR_SERVER_IP "echo 'Connected successfully'"
```
If this fails, wait a few more minutes.

#### Step 2: Create Directories
```bash
ssh ubuntu@YOUR_SERVER_IP << 'EOF'
sudo mkdir -p /var/www/html/api
sudo mkdir -p /var/www/html/downloads
sudo mkdir -p /var/log/video_downloader
sudo chown -R www-data:www-data /var/www/html
sudo chown -R www-data:www-data /var/log/video_downloader
echo "Directories created!"
EOF
```

#### Step 3: Upload API File
```bash
cd "D:\Projects\Personal Work\Savevideospk"
scp api/video-info.php ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/video-info.php /var/www/html/api/ && sudo chown www-data:www-data /var/www/html/api/video-info.php && echo 'API uploaded!'"
```

#### Step 4: Upload Python Script
```bash
scp download_video.py ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/download_video.py /var/www/html/ && sudo chmod +x /var/www/html/download_video.py && sudo chown www-data:www-data /var/www/html/download_video.py && echo 'Python script uploaded!'"
```

#### Step 5: Upload HTML Files (One by One)
```bash
# Index page
scp index.html ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/index.html /var/www/html/"

# Home page
scp home.html ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/home.html /var/www/html/"

# Platform pages
scp youtube-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/youtube-downloader.html /var/www/html/"

scp facebook-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/facebook-downloader.html /var/www/html/"

scp instagram-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/instagram-downloader.html /var/www/html/"

scp tiktok-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/tiktok-downloader.html /var/www/html/"

scp twitter-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/twitter-downloader.html /var/www/html/"

scp reddit-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/reddit-downloader.html /var/www/html/"

scp linkedin-downloader.html ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/linkedin-downloader.html /var/www/html/"

echo "All HTML files uploaded!"
```

#### Step 6: Set Final Permissions
```bash
ssh ubuntu@YOUR_SERVER_IP << 'EOF'
sudo chown -R www-data:www-data /var/www/html
sudo chmod -R 755 /var/www/html
sudo chmod 755 /var/www/html/downloads
echo "Permissions set!"
EOF
```

#### Step 7: Verify Deployment
```bash
ssh ubuntu@YOUR_SERVER_IP << 'EOF'
echo "=== Files in /var/www/html ==="
ls -lah /var/www/html/

echo ""
echo "=== Files in /var/www/html/api ==="
ls -lah /var/www/html/api/

echo ""
echo "=== yt-dlp version ==="
yt-dlp --version || echo "yt-dlp NOT installed - run: sudo pip3 install --break-system-packages --upgrade yt-dlp"

echo ""
echo "=== Python version ==="
python3 --version
EOF
```

#### Step 8: Test API
```bash
curl -X POST https://savevideos.pk/api/video-info.php \
  -H "Content-Type: application/json" \
  -d '{"url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}' | head -20
```

If you see JSON with video info, **it's working!**

#### Step 9: Open in Browser
Visit: **https://savevideos.pk**

## Alternative: Use FTP/SFTP Client

If SSH commands keep failing, use an FTP client like **WinSCP** or **FileZilla**:

1. Install WinSCP: https://winscp.net/
2. Connect to: `YOUR_SERVER_IP` with user `ubuntu`
3. Upload files to `/tmp/` first
4. Then SSH in and move them with sudo:
   ```bash
   sudo mv /tmp/*.php /var/www/html/api/
   sudo mv /tmp/*.py /var/www/html/
   sudo mv /tmp/*.html /var/www/html/
   sudo chown -R www-data:www-data /var/www/html
   ```

## Troubleshooting

### SSH Connection Refused
**Wait 10-15 minutes** - The server may have rate-limited your IP after many connection attempts.

### Still Can't Connect After Waiting
Check if SSH is running:
- Try from a different device/network
- Check VPS provider's console/dashboard
- Restart VPS if you have access to control panel

### Files Upload But Website Shows 500 Error
```bash
# Check PHP-FPM
ssh ubuntu@YOUR_SERVER_IP "sudo systemctl status php8.4-fpm"

# Check nginx
ssh ubuntu@YOUR_SERVER_IP "sudo systemctl status nginx"

# Check logs
ssh ubuntu@YOUR_SERVER_IP "sudo tail -50 /var/log/nginx/error.log"
```

## Success Indicators
✅ `ls -la /var/www/html/api/video-info.php` shows the file
✅ `curl https://savevideos.pk` returns HTML
✅ API test returns JSON with video information
✅ Opening https://savevideos.pk in browser shows your website

---

**Note:** The VPS SSH is currently not responding (likely rate-limited). Wait 5-10 minutes and try again.
