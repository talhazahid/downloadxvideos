# Fix SaveVideos.pk API - Step by Step

## 🎯 Current Situation
- ✅ Website loads: https://savevideos.pk
- ❌ API returns: `{"error":"Route not found"}`
- **Root Cause**: Node.js server is running an old version of server.js

## 🚀 The Fix (5 Minutes)

### Prerequisites
Your VPS is blocking repeated SSH attempts. **Wait 10 minutes**, then proceed.

### Option 1: Single Command Fix (Easiest)

Wait 10 minutes, then run this in **PowerShell** or **Git Bash**:

```bash
cd "D:\Projects\Personal Work\Savevideospk"

# Upload server.js
scp server.js ubuntu@YOUR_SERVER_IP:/tmp/

# Deploy and restart
ssh ubuntu@YOUR_SERVER_IP << 'ENDSSH'
sudo mv /tmp/server.js /var/www/html/
sudo chown www-data:www-data /var/www/html/server.js
cd /var/www/html
pm2 restart all || systemctl restart savevideospk || (pkill -f "node server.js"; nohup node server.js > /dev/null 2>&1 &)
ENDSSH

# Test
curl -X POST https://savevideos.pk/api/video/info -H "Content-Type: application/json" -d '{"url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}'
```

### Option 2: Step-by-Step Manual Upload

#### Step 1: Test SSH (wait if it fails)
```bash
ssh ubuntu@YOUR_SERVER_IP "echo 'Connection OK'"
```
**If this fails, wait 10 more minutes** - your IP is rate-limited.

#### Step 2: Upload server.js
```bash
cd "D:\Projects\Personal Work\Savevideospk"
scp server.js ubuntu@YOUR_SERVER_IP:/tmp/
```
Password: `YOUR_VPS_PASSWORD`

#### Step 3: Move to web root
```bash
ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/server.js /var/www/html/ && sudo chown www-data:www-data /var/www/html/server.js && echo 'File moved'"
```

#### Step 4: Find & Restart Node process
```bash
ssh ubuntu@YOUR_SERVER_IP << 'EOF'
# Check how Node is running
pm2 list || systemctl status savevideospk || ps aux | grep "node server.js"

# Restart it (try these in order until one works)
pm2 restart all ||
systemctl restart savevideospk ||
(pkill -f "node server.js" && cd /var/www/html && nohup node server.js > /dev/null 2>&1 &)

# Verify
sleep 2
curl -s http://localhost:3000/api/health || echo "Server not responding on port 3000"
EOF
```

#### Step 5: Test the API
```bash
curl -X POST https://savevideos.pk/api/video/info \
  -H "Content-Type: application/json" \
  -d '{"url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}' | head -20
```

**Expected output**: JSON with video title, duration, formats, etc.

### Option 3: Use FTP/SFTP Client (If SSH keeps failing)

1. **Download WinSCP**: https://winscp.net/eng/download.php
2. **Connect**:
   - Protocol: SFTP
   - Host: YOUR_SERVER_IP
   - Port: 22
   - Username: ubuntu
   - Password: YOUR_VPS_PASSWORD
3. **Upload**:
   - Navigate to `/tmp/` on VPS (right panel)
   - Upload `server.js` from `D:\Projects\Personal Work\Savevideospk\`
4. **SSH to move file**:
   ```bash
   ssh ubuntu@YOUR_SERVER_IP "sudo mv /tmp/server.js /var/www/html/ && pm2 restart all"
   ```

## 🧪 Verification

After deployment, these should all work:

### Test 1: Health Check
```bash
curl https://savevideos.pk/api/health
```
**Expected**: `{"status":"OK","message":"Video Downloader API is running",...}`

### Test 2: Video Info
```bash
curl -X POST https://savevideos.pk/api/video/info \
  -H "Content-Type: application/json" \
  -d '{"url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}'
```
**Expected**: JSON with video title "Rick Astley - Never Gonna Give You Up"

### Test 3: Website
Open in browser: https://savevideos.pk
Try downloading a YouTube video.

## 🐛 Troubleshooting

### SSH Still Blocked After Waiting
Your IP may be blocked for longer. Options:
1. Use mobile hotspot (different IP)
2. Use VPN
3. Contact VPS provider to unblock
4. Wait 1 hour

### "Cannot find module" errors
```bash
ssh ubuntu@YOUR_SERVER_IP "cd /var/www/html && sudo npm install"
```

### Server won't restart
```bash
ssh ubuntu@YOUR_SERVER_IP << 'EOF'
# Kill all Node processes
sudo pkill -9 node

# Start fresh
cd /var/www/html
sudo nohup node server.js > /var/log/savevideospk.log 2>&1 &

# Check logs
tail -20 /var/log/savevideospk.log
EOF
```

### Still getting "Route not found"
The old server.js is still running. Try:
```bash
ssh ubuntu@YOUR_SERVER_IP "sudo reboot"
```
Wait 2 minutes, then SSH back in and start the server.

## 📋 Complete File List to Upload (When SSH works)

### Critical (Upload Now):
- [x] server.js ← **THIS FIXES THE API!**

### Important (Upload Soon):
- [ ] download_video.py
- [ ] package.json

### Nice to Have (Upload Later):
- [ ] home.html
- [ ] youtube-downloader.html
- [ ] facebook-downloader.html
- [ ] instagram-downloader.html
- [ ] tiktok-downloader.html
- [ ] twitter-downloader.html
- [ ] reddit-downloader.html
- [ ] linkedin-downloader.html

## ⏱️ Timeline

1. **Wait 10 minutes** for SSH rate limit to reset
2. **Upload server.js** (30 seconds)
3. **Restart Node.js** (10 seconds)
4. **Test** (5 seconds)
5. **Done!** ✅

## 🎯 Success Criteria

You'll know it's working when:
- ✅ No more `{"error":"Route not found"}`
- ✅ API returns actual video information
- ✅ Website can download videos
- ✅ curl to `/api/health` returns status OK

---

**TL;DR**: Wait 10 minutes, upload server.js, restart Node, done!
