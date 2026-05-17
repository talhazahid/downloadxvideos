# Quick VPS Deployment - Copy & Paste Commands

## Your VPS Credentials
- **IP:** YOUR_SERVER_IP
- **Username:** ubuntu
- **Password:** YOUR_VPS_PASSWORD

---

## Step 1: Connect to VPS
```bash
ssh ubuntu@YOUR_SERVER_IP
```
**Password:** `YOUR_VPS_PASSWORD`

---

## Step 2: Upload Files (Run in NEW Windows PowerShell)
```powershell
scp -r "D:\Projects\Personal Work\Savevideospk" ubuntu@YOUR_SERVER_IP:/home/ubuntu/
```
**Password when prompted:** `YOUR_VPS_PASSWORD`

---

## Step 3: Run Setup (On VPS via SSH)
```bash
cd /home/ubuntu/savevideospk
chmod +x *.sh
bash vps-setup.sh
```

When it asks about uploaded files, press **Enter**

Then run:
```bash
bash setup-nginx.sh
bash setup-firewall.sh
bash setup-cleanup.sh
```

---

## ✅ Done! Access Your App:
- **http://YOUR_SERVER_IP**
- **http://YOUR_SERVER_IP:3000**

---

## Quick Commands
```bash
pm2 status                    # Check status
pm2 logs video-downloader     # View logs
pm2 restart video-downloader  # Restart
```

---

**Note:** Keep this file private (contains password)
