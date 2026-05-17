# Platform Health Monitoring Setup Guide

## Overview
Daily automated health checks for all 8 supported platforms with email alerts.

## Quick Setup (VPS)

### 1. Install Dependencies
```bash
cd ~/savevideospk
npm install nodemailer axios --save
```

### 2. Configure Gmail App Password

**IMPORTANT**: You need a Gmail App Password (not your regular password)

1. Go to https://myaccount.google.com/security
2. Enable **2-Step Verification**
3. Go to https://myaccount.google.com/apppasswords
4. Create app password for "Mail"
5. Copy the 16-character password (remove spaces)

### 3. Create Environment File

Create `.env.monitor` in the project root:

```bash
cat > ~/savevideospk/.env.monitor << 'EOF'
# Gmail SMTP Configuration
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=talha.zahid86@gmail.com
SMTP_PASS=your-16-char-app-password-here

# Server URL
MONITOR_SERVER_URL=http://localhost:3000

# Email From
EMAIL_FROM=noreply@savevideospk.com
EOF
```

Replace `your-16-char-app-password-here` with your Gmail app password.

### 4. Test the Monitor

```bash
cd ~/savevideospk
bash test-monitor.sh
```

This will test all platforms WITHOUT sending emails.

### 5. Set Up Daily Cron Job

**Option A: Automatic Setup**
```bash
bash setup-health-monitor.sh
```

**Option B: Manual Setup**
```bash
# Add to crontab (2 AM daily)
crontab -e
```

Add this line:
```
0 2 * * * cd ~/savevideospk && export $(cat .env.monitor | xargs) && node platform-health-monitor.js >> logs/cron.log 2>&1
```

### 6. Verify Cron Job

```bash
# View cron jobs
crontab -l

# Test manually with email
cd ~/savevideospk
source .env.monitor
node platform-health-monitor.js
```

## Files

- `platform-health-monitor.js` - Main monitoring script
- `setup-health-monitor.sh` - Automated setup
- `test-monitor.sh` - Test without emails
- `.env.monitor` - Configuration (create this)
- `test-urls.json` - Test URL reference
- `logs/platform-health.log` - Results log
- `logs/cron.log` - Cron execution log

## Updating Test URLs

Edit `platform-health-monitor.js` and update the `TEST_URLS` object with fresh working URLs:

```javascript
const TEST_URLS = {
    instagram: 'https://www.instagram.com/reel/...',
    tiktok: 'https://www.tiktok.com/@.../video/...',
    // ... etc
};
```

## Cron Schedule Examples

```bash
# 2 AM daily (recommended)
0 2 * * *

# 8 AM daily
0 8 * * *

# Every 6 hours
0 */6 * * *

# Twice daily (2 AM and 2 PM)
0 2,14 * * *
```

## Email Alert Format

When platforms fail, you'll receive:

```
Subject: 🚨 SaveVideosPK: 3 Platform(s) Failing

Platform Health Monitor Alert
================================
Date: 2026-01-29 02:00:00
Failed Platforms: 3/8

❌ FAILED PLATFORMS:

TIKTOK
  URL: https://www.tiktok.com/...
  Error: Failed to extract video
  Status Code: 500

... more details ...

✅ PASSED PLATFORMS (5):
  • instagram: Video by conex_mike...
  • facebook: Facebook Public Post...
  ... etc
```

## Logs

View recent results:
```bash
# View last 20 health checks
tail -20 ~/savevideospk/logs/platform-health.log | jq

# View cron execution log
tail -f ~/savevideospk/logs/cron.log

# View today's checks
grep "$(date +%Y-%m-%d)" ~/savevideospk/logs/platform-health.log
```

## Troubleshooting

### No emails received?
1. Check SMTP credentials in `.env.monitor`
2. Ensure Gmail app password (not regular password)
3. Check logs: `tail ~/savevideospk/logs/cron.log`
4. Test manually: `source .env.monitor && node platform-health-monitor.js`

### All platforms failing?
1. Check server is running: `pm2 list`
2. Check server URL: `curl http://localhost:3000`
3. Update test URLs in `platform-health-monitor.js`

### Cron not running?
1. Check crontab: `crontab -l`
2. Check cron service: `sudo systemctl status cron`
3. Check permissions: `ls -la platform-health-monitor.js`

## Manual Commands

```bash
# Run health check now (with email)
cd ~/savevideospk
source .env.monitor
node platform-health-monitor.js

# Run test (no email)
bash test-monitor.sh

# View all logs
cat logs/platform-health.log | jq

# Count failures by platform
cat logs/platform-health.log | jq '.errors | keys[]' | sort | uniq -c

# Check if cron is working
grep CRON /var/log/syslog | tail
```

## Maintenance

### Update Test URLs Monthly
Social media posts expire. Update URLs in `platform-health-monitor.js` with fresh content.

### Review Logs Weekly
Check `logs/platform-health.log` for patterns in failures.

### Rotate Logs (optional)
```bash
# Add to crontab to rotate logs monthly
0 0 1 * * mv ~/savevideospk/logs/platform-health.log ~/savevideospk/logs/platform-health.log.$(date +\%Y\%m)
```

## Security Notes

- `.env.monitor` contains sensitive credentials - DO NOT commit to git
- Use Gmail App Passwords, never regular passwords
- Restrict file permissions: `chmod 600 .env.monitor`
- Add to `.gitignore`: `.env.monitor`

## Support

For issues, check:
1. Server logs: `pm2 logs server`
2. Health monitor logs: `tail logs/cron.log`
3. Manual test: `bash test-monitor.sh`
