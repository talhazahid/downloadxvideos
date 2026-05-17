# 🤖 Automated Health Check & Auto-Fix System

This system automatically monitors your video downloader service every 30 minutes and fixes issues automatically so you can sleep worry-free.

## What It Does

### ✅ Every 30 Minutes
1. **Server Health Check** - Verifies the server is running
2. **Platform Testing** - Tests Instagram, TikTok, YouTube extraction
3. **Auto-Restart** - Restarts server if 3+ tests fail
4. **Log Monitoring** - Checks for excessive errors

### ✅ Every 12 Hours
1. **yt-dlp Version Check** - Checks for updates automatically
2. **Auto-Update** - Downloads and installs new versions
3. **Server Restart** - Restarts after update if needed

### ✅ On Failure
- **Auto-Recovery** - Restarts the server automatically
- **Logging** - Records all checks and fixes in `/logs/health-check.log`
- **Testing** - Re-tests after fixes to confirm they worked

## How It Works

### Flow Diagram
```
Every 30 minutes:
  ├─ Check server running
  │  └─ If down → Restart
  ├─ Test Instagram (critical)
  ├─ Test TikTok & YouTube
  │  └─ If 3+ fail → Restart server
  ├─ Check logs for errors
  │  └─ If high errors → Warn
  └─ Update yt-dlp (every 12h)
     └─ If updated → Restart server
```

## Features

### 🚨 Alert System
- **🔴 Critical**: 3+ platform tests fail → Auto-restart
- **🟠 Warning**: 1-2 platform tests fail → Log warning
- **🟡 Info**: Normal operation → Log check completion

### 📊 Automatic Fixes
| Issue | Auto-Fix |
|-------|----------|
| Server not running | Restart server |
| Video extraction failing | Update yt-dlp + restart |
| High error rate in logs | Log warning |
| Multiple platform failures | Restart + re-test |

### 📝 Logging
All checks logged to: `/home/ubuntu/savevideospk/logs/health-check.log`

Example log:
```
[2025-10-25T04:14:25.574Z] [INFO] 🚀 Starting health check cycle
[2025-10-25T04:14:26.455Z] [INFO] ✅ yt-dlp is up to date
[2025-10-25T04:14:27.811Z] [INFO] ✅ Instagram: SUCCESS
[2025-10-25T04:14:29.709Z] [INFO] ✅ Health check completed successfully
```

## Installation (Already Done on VPS)

### Step 1: Deploy Script
```bash
scp health-check.js ubuntu@YOUR_SERVER_IP:~/savevideospk/
```

### Step 2: Start with PM2
```bash
cd ~/savevideospk
pm2 start health-check.js --name health-monitor
pm2 save
```

### Step 3: Enable Cron-Based Scheduling (Optional Alternative)
```bash
# Add to crontab (runs every 30 minutes)
*/30 * * * * cd /home/ubuntu/savevideospk && node health-check.js >> /dev/null 2>&1
```

## Monitoring

### View Real-Time Logs
```bash
pm2 logs health-monitor
```

### View Historical Logs
```bash
cat ~/savevideospk/logs/health-check.log
tail -50 ~/savevideospk/logs/health-check.log
grep ERROR ~/savevideospk/logs/health-check.log
```

### Check Status
```bash
pm2 status health-monitor
pm2 info health-monitor
```

## Configuration

Edit `health-check.js` to customize:

```javascript
const CONFIG = {
    CHECK_INTERVAL: 30 * 60 * 1000,     // Check every 30 minutes
    RESTART_THRESHOLD: 3,               // Restart if 3+ tests fail
    YTDLP_CHECK_INTERVAL: 12,          // Check yt-dlp every 12 hours
    API_BASE: 'http://localhost:3000'  // Server address
};
```

## What Happens If

### Server Crashes
- ✅ Health check detects server down
- ✅ Automatically restarts via PM2
- ✅ Re-tests all platforms
- ✅ Logs the incident

### yt-dlp Breaks (Like Instagram Issue)
- ✅ Update available detected
- ✅ Automatically updates yt-dlp
- ✅ Restarts server with new version
- ✅ Tests all platforms
- ✅ Confirms working

### Platform Extraction Fails
- ✅ First failure logged as warning
- ✅ After 3 failures, server restarts
- ✅ Re-tests to confirm fix
- ✅ Notifies if still failing

## Troubleshooting

### Check if health-monitor is running
```bash
pm2 list | grep health-monitor
```

### View errors
```bash
pm2 logs health-monitor --err
tail -20 ~/.pm2/logs/health-monitor-error.log
```

### Manually trigger check
```bash
node ~/savevideospk/health-check.js
```

### Restart health monitor
```bash
pm2 restart health-monitor
```

## What You Need to Do

### Nothing! ✅
The system is set up to:
- Run automatically every 30 minutes
- Fix issues without user intervention
- Restart on failure
- Update yt-dlp automatically
- Log all activities

Just check logs occasionally to see it's working:
```bash
pm2 logs health-monitor --lines 50
```

## Testing

### Force a test immediately
```bash
cd ~/savevideospk && node health-check.js
```

You should see output like:
```
🚀 Starting health check cycle
✅ yt-dlp is up to date
✅ Instagram: SUCCESS
✅ Health check completed successfully
```

## What This Prevents

| Problem | Before | After |
|---------|--------|-------|
| Instagram stops working overnight | ❌ Manual fix required next morning | ✅ Auto-fixed in 30 min |
| yt-dlp gets outdated | ❌ Service breaks | ✅ Auto-updated |
| Server crashes | ❌ Manual restart needed | ✅ Auto-restarts |
| Multiple platforms fail | ❌ Extensive debugging | ✅ Auto-fixed |

## Summary

You now have a **24/7 automated monitoring and repair system**. If something breaks, it will be automatically detected and fixed within 30 minutes. You can sleep knowing your service is being constantly monitored and maintained.

No more manual fixes needed! 🎉
