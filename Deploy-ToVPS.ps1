# PowerShell Deployment Script for SaveVideos.pk
# Run with: powershell -ExecutionPolicy Bypass -File Deploy-ToVPS.ps1

$VPS_IP = "YOUR_SERVER_IP"
$VPS_USER = "ubuntu"
$PASSWORD = "YOUR_VPS_PASSWORD"
$WEB_ROOT = "/var/www/html"

Write-Host "=== Deploying SaveVideos.pk to VPS ===" -ForegroundColor Cyan
Write-Host "VPS: $VPS_IP" -ForegroundColor Yellow
Write-Host ""

# Function to execute SSH command with password
function Invoke-SSHCommand {
    param(
        [string]$Command
    )

    $plink = "plink"  # PuTTY's command-line tool
    $sshCommand = "ssh"

    # Try with expect (if available)
    $expectScript = @"
spawn ssh -o StrictHostKeyChecking=no $VPS_USER@$VPS_IP "$Command"
expect "password:"
send "$PASSWORD\r"
interact
"@

    # Use regular SSH (will prompt for password)
    & ssh -o StrictHostKeyChecking=no "$VPS_USER@$VPS_IP" $Command
}

# Step 1: Create directories
Write-Host "Step 1/7: Creating directories on VPS..." -ForegroundColor Green
Write-Host "You will be prompted for password: $PASSWORD" -ForegroundColor Yellow
$createDirs = "sudo mkdir -p $WEB_ROOT/api $WEB_ROOT/downloads /var/log/video_downloader && sudo chown -R www-data:www-data $WEB_ROOT /var/log/video_downloader && echo 'Directories created'"
ssh -o StrictHostKeyChecking=no "$VPS_USER@$VPS_IP" $createDirs

# Step 2: Upload API file
Write-Host "`nStep 2/7: Uploading API file..." -ForegroundColor Green
scp -o StrictHostKeyChecking=no "api\video-info.php" "$VPS_USER@${VPS_IP}:/tmp/"
ssh -o StrictHostKeyChecking=no "$VPS_USER@$VPS_IP" "sudo mv /tmp/video-info.php $WEB_ROOT/api/ && sudo chown www-data:www-data $WEB_ROOT/api/video-info.php && echo 'API uploaded'"

# Step 3: Upload Python script
Write-Host "`nStep 3/7: Uploading Python script..." -ForegroundColor Green
scp -o StrictHostKeyChecking=no "download_video.py" "$VPS_USER@${VPS_IP}:/tmp/"
ssh -o StrictHostKeyChecking=no "$VPS_USER@$VPS_IP" "sudo mv /tmp/download_video.py $WEB_ROOT/ && sudo chmod +x $WEB_ROOT/download_video.py && sudo chown www-data:www-data $WEB_ROOT/download_video.py && echo 'Python script uploaded'"

# Step 4: Upload HTML files
Write-Host "`nStep 4/7: Uploading HTML files..." -ForegroundColor Green
$htmlFiles = @(
    "index.html",
    "home.html",
    "youtube-downloader.html",
    "facebook-downloader.html",
    "instagram-downloader.html",
    "tiktok-downloader.html",
    "twitter-downloader.html",
    "reddit-downloader.html",
    "linkedin-downloader.html"
)

foreach ($file in $htmlFiles) {
    if (Test-Path $file) {
        Write-Host "  Uploading $file..." -ForegroundColor Gray
        scp -o StrictHostKeyChecking=no $file "$VPS_USER@${VPS_IP}:/tmp/"
        ssh -o StrictHostKeyChecking=no "$VPS_USER@$VPS_IP" "sudo mv /tmp/$file $WEB_ROOT/"
    }
}

# Step 5: Set permissions
Write-Host "`nStep 5/7: Setting permissions..." -ForegroundColor Green
ssh -o StrictHostKeyChecking=no "$VPS_USER@$VPS_IP" "sudo chown -R www-data:www-data $WEB_ROOT && sudo chmod -R 755 $WEB_ROOT && echo 'Permissions set'"

# Step 6: Verify installation
Write-Host "`nStep 6/7: Verifying installation..." -ForegroundColor Green
ssh -o StrictHostKeyChecking=no "$VPS_USER@$VPS_IP" "ls -la $WEB_ROOT/ && echo '' && ls -la $WEB_ROOT/api/"

# Step 7: Check yt-dlp
Write-Host "`nStep 7/7: Checking yt-dlp..." -ForegroundColor Green
ssh -o StrictHostKeyChecking=no "$VPS_USER@$VPS_IP" "yt-dlp --version || echo 'yt-dlp not installed'"

Write-Host "`n=== Deployment Complete! ===" -ForegroundColor Cyan
Write-Host "Website URL: https://savevideos.pk" -ForegroundColor Green
Write-Host "API Endpoint: https://savevideos.pk/api/video-info.php" -ForegroundColor Green
Write-Host "`nTest the API with:" -ForegroundColor Yellow
Write-Host 'curl -X POST https://savevideos.pk/api/video-info.php -H "Content-Type: application/json" -d "{\"url\":\"https://www.youtube.com/watch?v=dQw4w9WgXcQ\"}"' -ForegroundColor Gray
