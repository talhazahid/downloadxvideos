# Video Downloader - Deployment Guide

This guide provides detailed instructions for deploying the Video Downloader application across various environments. The project supports two backend modes:

1. **Node.js Backend** (Recommended): Full functionality with yt-dlp for direct downloads. Requires VPS/Docker/VM.
2. **PHP Safe Mode** (Shared Hosting): Limited to video info and download instructions (no direct downloads due to exec() restrictions).

## Environment Requirements
- **Node.js Backend**: Node.js 16+, Python 3.6+, yt-dlp, writable downloads directory.
- **PHP Safe Mode**: PHP 7.4+, no exec() required, but limited features.
- **Common**: HTTPS recommended, firewall for ports 80/443/3000.

## 1. Local Development
### Setup
1. Clone repository: `git clone <repo-url> && cd download-videos`
2. Install Node dependencies: `npm install`
3. Install yt-dlp: `pip install --upgrade yt-dlp`
4. Verify setup: Visit `http://localhost:3000/api/check-setup` after starting server
5. Start server: `npm run dev` (development) or `npm start` (production)

### Testing Locally
- Frontend: `http://localhost:3000`
- API: `http://localhost:3000/api/health`
- Use [TESTING.md](TESTING.md) for full checklist

### Configuration
- `.env` file (optional):
  ```
  PORT=3000
  NODE_ENV=development
  DOWNLOADS_RETENTION_HOURS=1
  ```

## 2. VPS/Cloud Server Deployment (Node.js - Full Features)
### Platforms: DigitalOcean, AWS EC2, Linode, Vultr (Ubuntu 22.04 recommended)

#### Server Setup (Ubuntu/Debian)
1. **Update System**:
   ```
   sudo apt update && sudo apt upgrade -y
   sudo apt install curl wget unzip -y
   ```

2. **Install Node.js (18.x LTS)**:
   ```
   curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
   sudo apt-get install -y nodejs
   node --version  # Should show v18.x
   ```

3. **Install Python & yt-dlp**:
   ```
   sudo apt install python3 python3-pip python3-venv -y
   pip3 install --user yt-dlp
   yt-dlp --version  # Verify installation
   ```

4. **Install PM2 (Process Manager)**:
   ```
   sudo npm install -g pm2
   ```

5. **Firewall Setup** (UFW):
   ```
   sudo ufw allow OpenSSH
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw allow 3000/tcp  # For direct Node access (optional)
   sudo ufw enable
   ```

#### Application Deployment
1. **Clone & Install**:
   ```
   git clone <your-repo-url> video-downloader
   cd video-downloader
   npm install --production
   ```

2. **Environment**:
   Create `.env`:
   ```
   PORT=3000
   NODE_ENV=production
   DOWNLOADS_RETENTION_HOURS=1
   ```

3. **Start with PM2**:
   ```
   pm2 start server.js --name "video-downloader"
   pm2 save
   pm2 startup  # Follow instructions for boot startup
   pm2 logs video-downloader  # Monitor logs
   ```

4. **Test**:
   - `curl http://your-ip:3000/api/health`
   - Visit `http://your-ip:3000`

#### Nginx Reverse Proxy (Recommended)
1. **Install Nginx**:
   ```
   sudo apt install nginx -y
   sudo systemctl enable nginx
   ```

2. **Configure Site** (`/etc/nginx/sites-available/video-downloader`):
   ```
   server {
       listen 80;
       server_name your-domain.com www.your-domain.com;
       
       # Security headers
       add_header X-Frame-Options "SAMEORIGIN" always;
       add_header X-XSS-Protection "1; mode=block" always;
       add_header X-Content-Type-Options "nosniff" always;
       add_header Referrer-Policy "no-referrer-when-downgrade" always;
       add_header Content-Security-Policy "default-src 'self' http: https: data: blob: 'unsafe-inline'" always;
       
       # Static files
       location / {
           root /path/to/video-downloader;
           try_files $uri $uri/ /index.html;
           expires 1d;
           add_header Cache-Control "public";
       }
       
       # Proxy API to Node.js
       location /api/ {
           proxy_pass http://localhost:3000;
           proxy_http_version 1.1;
           proxy_set_header Upgrade $http_upgrade;
           proxy_set_header Connection 'upgrade';
           proxy_set_header Host $host;
           proxy_set_header X-Real-IP $remote_addr;
           proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
           proxy_set_header X-Forwarded-Proto $scheme;
           proxy_cache_bypass $http_upgrade;
           proxy_connect_timeout 60s;
           proxy_send_timeout 60s;
           proxy_read_timeout 60s;
       }
       
       # Downloads (direct from Node)
       location /api/download/ {
           proxy_pass http://localhost:3000;
           proxy_buffering off;  # For large files
           proxy_request_buffering off;
           proxy_max_temp_file_size 0;
           proxy_read_timeout 300s;
           proxy_send_timeout 300s;
       }
   }
   ```

3. **Enable & Restart**:
   ```
   sudo ln -s /etc/nginx/sites-available/video-downloader /etc/nginx/sites-enabled/
   sudo nginx -t
   sudo systemctl restart nginx
   ```

4. **SSL with Certbot**:
   ```
   sudo apt install certbot python3-certbot-nginx -y
   sudo certbot --nginx -d your-domain.com -d www.your-domain.com
   sudo systemctl reload nginx
   ```

#### Monitoring & Maintenance
- Logs: `pm2 logs video-downloader` or `tail -f combined.log`
- Update: `git pull && npm install && pm2 restart video-downloader && pip install --upgrade yt-dlp`
- Backup: Rsync project dir, database if added
- Monitoring: Use PM2 monit or external tools like New Relic

## 3. Docker Deployment
### Single Container
1. **Build**:
   ```
   docker build -t video-downloader .
   ```

2. **Run**:
   ```
   docker run -d -p 3000:3000 \
     -v $(pwd)/downloads:/app/downloads \
     -e NODE_ENV=production \
     --name video-downloader \
     video-downloader
   ```

### Docker Compose (Recommended)
Create `docker-compose.yml`:
```
version: '3.8'
services:
  app:
    build: .
    ports:
      - "3000:3000"
    volumes:
      - ./downloads:/app/downloads
      - ./logs:/app/logs
    environment:
      - NODE_ENV=production
      - DOWNLOADS_RETENTION_HOURS=1
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/api/health"]
      interval: 30s
      timeout: 10s
      retries: 3
```

Run: `docker-compose up -d`

Update: `docker-compose pull && docker-compose up -d`

## 4. Shared Hosting (cPanel/Plesk - PHP Safe Mode)
**Limitations**: No direct downloads (exec() disabled). Shows instructions only.

### Setup
1. **Upload Files**:
   - Use File Manager/FTP to upload all files to public_html or subdomain
   - Set permissions: 755 for directories, 644 for PHP/HTML/JS

2. **Configuration**:
   - `.htaccess` for CORS (already included):
     ```
     Header always set Access-Control-Allow-Origin "*"
     Header always set Access-Control-Allow-Methods "POST, GET, OPTIONS"
     Header always set Access-Control-Allow-Headers "Content-Type"
     ```
   - Create `downloads` folder, set 755 permissions (writable if exec enabled)

3. **Test**:
   - Visit `yourdomain.com` - frontend loads
   - `/api/health.php` - shows safe mode
   - `/api/video-info-safe.php` - returns platform info + instructions
   - `/api/download-safe.php` - detailed download alternatives

4. **Enhancements** (if exec allowed):
   - Test `/api/video-info.php` and `/api/download.php`
   - Install yt-dlp via cPanel terminal if available

### cPanel-Specific
- **Cron Jobs**: For file cleanup (if downloads work):
  ```
  0 * * * * find /home/username/public_html/downloads -type f -mtime +1 -delete
  ```
- **Error Logs**: Check cPanel Error Logs for PHP issues
- **PHP Version**: Set to 8.0+ in MultiPHP Manager

## 5. Serverless/Platform-as-a-Service
### Vercel (Node.js - API Routes Adaptation)
**Limitations**: No persistent storage/downloads. Use for info only or integrate S3.

1. **Adapt for Vercel**:
   - Move API to `/api` folder as serverless functions
   - Use Vercel Blob for temporary storage
   - Update `vercel.json`:
     ```
     {
       "functions": {
         "api/**/*.js": { "maxDuration": 30 }
       },
       "rewrites": [{ "source": "/api/(.*)", "destination": "/api/$1" }]
     }
     ```

2. **Deploy**:
   - `vercel --prod`
   - Set env vars in dashboard

3. **Safe Mode Fallback**: Host PHP on separate shared hosting

### Railway/Heroku
1. **Heroku**:
   - Add buildpacks: `heroku buildpacks:add heroku/nodejs` then `heroku buildpacks:add heroku/python`
   - Procfile: `web: npm start`
   - `heroku create && git push heroku main`
   - Add-ons: For storage (but limited for downloads)

2. **Railway**:
   - Connect GitHub repo
   - Add services: Node.js + Python
   - Env vars: PORT, NODE_ENV
   - Volumes for downloads (if supported)

**Note**: Serverless not ideal for downloads due to timeouts/storage. Use VPS for production.

## 6. Update & Maintenance Scripts
### yt-dlp Update
- Local: `npm run update-yt-dlp`
- VPS: Add to crontab: `0 2 * * 0 pip install --upgrade yt-dlp` (weekly)

### Full Update Script (VPS)
Create `update.sh`:
```
#!/bin/bash
cd /path/to/video-downloader
git pull origin main
npm install --production
pip install --upgrade yt-dlp
pm2 restart video-downloader
echo "Updated at $(date)" >> update.log
```

Run: `chmod +x update.sh && ./update.sh`

### Monitoring
- Health endpoint: Cron job to alert if `/api/health` fails
- Disk space: Monitor downloads dir, auto-cleanup every hour
- Logs: Rotate with logrotate for production

## Troubleshooting
- **yt-dlp fails**: Update yt-dlp, check Python path
- **Downloads timeout**: Increase timeout, check bandwidth
- **CORS errors**: Verify .htaccess/Nginx config
- **Safe mode limitations**: Upgrade to VPS for full features
- **File permissions**: `chown -R www-data:www-data downloads` (Linux)

## Production Checklist
- [ ] HTTPS enforced
- [ ] Rate limiting tuned
- [ ] Logs monitored (errors <1%)
- [ ] Backups scheduled
- [ ] Security scan (no vulnerabilities)
- [ ] Load test (100 users)

**Last Updated:** 2025-09-27