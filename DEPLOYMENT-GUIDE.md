# VPS Deployment Guide

## Your VPS Details
- **VPS Name:** vps-e1c8290d.vps.ovh.net
- **IPv4:** YOUR_SERVER_IP
- **Username:** ubuntu

## Quick Setup (3 Steps)

### Step 1: Connect to VPS
```bash
ssh ubuntu@YOUR_SERVER_IP
```

### Step 2: Upload Project Files
From your Windows machine (in a NEW terminal):
```bash
scp -r "D:\Projects\Personal Work\Savevideospk" ubuntu@YOUR_SERVER_IP:/home/ubuntu/
```

### Step 3: Run Setup Scripts
On the VPS:
```bash
cd /home/ubuntu/savevideospk
chmod +x *.sh
bash vps-setup.sh
bash setup-nginx.sh
bash setup-firewall.sh
bash setup-cleanup.sh
```

## Your App URLs
- **Main:** http://YOUR_SERVER_IP
- **Direct:** http://YOUR_SERVER_IP:3000
- **Health Check:** http://YOUR_SERVER_IP/api/health

## Useful Commands

### PM2 (Process Manager)
```bash
pm2 status                    # Check app status
pm2 logs video-downloader     # View logs
pm2 restart video-downloader  # Restart app
pm2 stop video-downloader     # Stop app
pm2 monit                     # Monitor resources
```

### Nginx
```bash
sudo systemctl status nginx   # Check Nginx status
sudo systemctl restart nginx  # Restart Nginx
sudo nginx -t                 # Test config
```

### Firewall
```bash
sudo ufw status              # Check firewall status
sudo ufw allow PORT/tcp      # Open a port
```

### Logs
```bash
# App logs
pm2 logs video-downloader

# Nginx logs
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# System logs
sudo journalctl -u nginx -f
```

## Troubleshooting

### App not starting?
```bash
cd /home/ubuntu/savevideospk
pm2 logs video-downloader --lines 100
```

### Port already in use?
```bash
sudo lsof -i :3000
sudo kill -9 PID_NUMBER
pm2 restart video-downloader
```

### yt-dlp not working?
```bash
sudo pip3 install --upgrade yt-dlp
yt-dlp --version
```

### Check disk space
```bash
df -h
du -sh /home/ubuntu/savevideospk/downloads
```

## Security Checklist
- ✅ Firewall enabled (UFW)
- ✅ Auto-cleanup configured
- ✅ Nginx reverse proxy
- ✅ PM2 auto-restart
- ✅ Rate limiting in code

## Next Steps
1. Point your domain to: YOUR_SERVER_IP
2. Setup SSL certificate (Let's Encrypt)
3. Configure PropellerAds monetization
4. Setup monitoring/alerts

## Support
- PM2 Issues: https://pm2.keymetrics.io/docs/
- Nginx Docs: https://nginx.org/en/docs/
- yt-dlp: https://github.com/yt-dlp/yt-dlp
