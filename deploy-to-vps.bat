@echo off
REM Deploy video downloader to VPS - Windows Script
REM Usage: deploy-to-vps.bat

set VPS_IP=YOUR_SERVER_IP
set VPS_USER=ubuntu
set WEB_ROOT=/var/www/html

echo === Deploying to VPS: %VPS_IP% ===
echo.

REM Create directories
echo Creating directories...
ssh %VPS_USER%@%VPS_IP% "sudo mkdir -p %WEB_ROOT%/api && sudo chown -R www-data:www-data %WEB_ROOT%"

REM Upload API file
echo Uploading api/video-info.php...
scp "api\video-info.php" %VPS_USER%@%VPS_IP%:/tmp/
ssh %VPS_USER%@%VPS_IP% "sudo mv /tmp/video-info.php %WEB_ROOT%/api/ && sudo chown www-data:www-data %WEB_ROOT%/api/video-info.php"

REM Upload Python script
echo Uploading download_video.py...
scp download_video.py %VPS_USER%@%VPS_IP%:/tmp/
ssh %VPS_USER%@%VPS_IP% "sudo mv /tmp/download_video.py %WEB_ROOT%/ && sudo chmod +x %WEB_ROOT%/download_video.py && sudo chown www-data:www-data %WEB_ROOT%/download_video.py"

REM Upload HTML files
echo Uploading HTML files...
for %%f in (index.html home.html youtube-downloader.html facebook-downloader.html instagram-downloader.html tiktok-downloader.html twitter-downloader.html reddit-downloader.html linkedin-downloader.html) do (
    if exist "%%f" (
        echo   - %%f
        scp "%%f" %VPS_USER%@%VPS_IP%:/tmp/
        ssh %VPS_USER%@%VPS_IP% "sudo mv /tmp/%%f %WEB_ROOT%/ && sudo chown www-data:www-data %WEB_ROOT%/%%f"
    )
)

REM Create downloads directory
echo Creating downloads directory...
ssh %VPS_USER%@%VPS_IP% "sudo mkdir -p %WEB_ROOT%/downloads && sudo chown -R www-data:www-data %WEB_ROOT%/downloads && sudo chmod 755 %WEB_ROOT%/downloads"

REM Create log directory
echo Creating log directory...
ssh %VPS_USER%@%VPS_IP% "sudo mkdir -p /var/log/video_downloader && sudo chown -R www-data:www-data /var/log/video_downloader"

REM Set permissions
echo Setting permissions...
ssh %VPS_USER%@%VPS_IP% "sudo chown -R www-data:www-data %WEB_ROOT% && sudo chmod -R 755 %WEB_ROOT%"

echo.
echo === Deployment Complete! ===
echo Website URL: https://savevideos.pk
echo API Endpoint: https://savevideos.pk/api/video-info.php
echo.
echo Test the deployment by opening https://savevideos.pk in your browser
pause
