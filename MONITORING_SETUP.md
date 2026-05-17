# AI-Powered Platform Monitoring & Self-Healing System

This automated system monitors all video download platforms every 6 hours, detects issues, and can automatically fix common problems.

## Features

- ✅ **Automated Testing**: Tests all platforms (TikTok, Instagram, Facebook, Twitter, LinkedIn, etc.) every 6 hours
- 🔍 **Issue Detection**: Identifies common problems like validation errors, API failures, URL expiration
- 🤖 **AI Self-Healing**: Automatically fixes issues like strict validation, format problems, outdated dependencies
- 🚀 **Auto-Deploy**: Deploys fixes to VPS and restarts the server
- 📊 **Dashboard**: Web-based dashboard to view test results and issues
- 📧 **Notifications**: Generates notification summaries (can be extended to email/Slack)

## Quick Setup

### 1. Install Monitoring System

```bash
# Make setup script executable
chmod +x setup-monitoring.sh

# Run setup
./setup-monitoring.sh
```

This will:
- Install dependencies
- Create logs directory
- Setup cron job to run every 6 hours

### 2. Configure Environment

Update `.env` with your VPS credentials (already configured):
```env
PORT=3000
VPS_HOST=YOUR_SERVER_IP
VPS_USER=ubuntu
```

### 3. Test Manually

```bash
# Test only (no auto-fix, no deploy)
node monitor-with-deploy.js

# Test with auto-fix (local only)
node monitor-with-deploy.js --auto-fix

# Test with auto-fix AND auto-deploy to VPS
node monitor-with-deploy.js --auto-fix --auto-deploy
```

### 4. View Dashboard

Add route to your server.js:
```javascript
app.get('/monitor-dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, 'monitor-dashboard.html'));
});
```

Then visit: `http://localhost:3000/monitor-dashboard` or `http://savevideoz.com/monitor-dashboard`

## How It Works

### 1. Testing Phase

The monitor tests each platform with real URLs:
- Fetches video info
- Tests download endpoint
- Validates quality parameters
- Checks for common errors

### 2. Analysis Phase

Analyzes all errors and categorizes them:
- **quality_validation**: Quality parameter too strict
- **format_validation**: Format ID validation too strict
- **extraction_failed**: yt-dlp needs updating
- **url_expired**: URL expiration (expected)
- **timeout**: Network/performance issues

### 3. Fix Generation Phase

Generates fixes based on issue types:
- Updates validation regex patterns
- Fixes API response mappings
- Updates yt-dlp
- Documents expected behaviors

### 4. Auto-Fix Phase (Optional)

If `--auto-fix` enabled:
- Backs up files before modifying
- Applies code fixes
- Runs commands (like yt-dlp -U)
- Saves results

### 5. Deploy Phase (Optional)

If `--auto-deploy` enabled after fixes:
- Uploads modified files to VPS
- Restarts PM2
- Runs health checks
- Re-tests to verify fixes
- Rolls back if deployment fails

### 6. Notification Phase

Generates summary:
- Total tests run
- Pass/fail counts
- Issues found
- Fixes applied
- Deployment status

## Cron Job

The system runs automatically via cron every 6 hours:

```bash
# View current cron jobs
crontab -l

# View logs
tail -f logs/monitor-cron.log

# View results
cat platform-test-results.json
```

## Files

- `platform-monitor.js` - Core monitoring and testing logic
- `monitor-with-deploy.js` - Enhanced version with auto-deploy
- `auto-deploy.js` - VPS deployment functions
- `monitor-dashboard.html` - Web dashboard
- `setup-monitoring.sh` - Setup script
- `platform-test-results.json` - Latest test results
- `platform-monitor.log` - Detailed logs

## Example Workflow

**Scenario**: TikTok updates their API, causing "Invalid quality parameter" errors

1. **6-hour cron runs** → Monitor tests all platforms
2. **Issue detected** → TikTok returning quality value "original" but validation only accepts ["HD", "Medium", "Low"]
3. **Fix generated** → Update validation regex to accept more formats
4. **Auto-fix applied** → Code updated, backup created
5. **Auto-deploy** → Files uploaded to VPS, PM2 restarted
6. **Verification** → Re-test confirms fix works
7. **Notification** → Summary saved to JSON (can email/Slack)

## Manual Commands

```bash
# Test specific platform
node -e "const PM = require('./platform-monitor'); const m = new PM(); m.testPlatform('tiktok', require('./platform-monitor').PLATFORM_TESTS.tiktok).then(console.log)"

# Deploy changes manually
node auto-deploy.js deploy

# View latest results
cat platform-test-results.json | python -m json.tool

# Check if cron is running
grep CRON /var/log/syslog | tail -20
```

## Extending the System

### Add New Platform

Edit `platform-monitor.js` and add to `PLATFORM_TESTS`:

```javascript
newplatform: {
    name: 'NewPlatform',
    urls: ['https://newplatform.com/video/123'],
    expectedFormats: ['HD', 'Best Available']
}
```

### Add New Fix Pattern

Edit `platform-monitor.js` and add to `ISSUE_PATTERNS`:

```javascript
'New Error Message': {
    file: 'server.js',
    fix: 'custom_fix_function',
    description: 'What this fixes',
    priority: 'high'
}
```

### Add Notifications

Edit `auto-deploy.js` in the `notifyIssues()` function:

```javascript
// Add email
const nodemailer = require('nodemailer');
await transporter.sendMail({
    to: 'admin@savevideoz.com',
    subject: `Platform Monitor: ${notification.totalFailed} issues`,
    text: JSON.stringify(notification, null, 2)
});

// Add Slack webhook
await fetch('https://hooks.slack.com/services/YOUR/WEBHOOK/URL', {
    method: 'POST',
    body: JSON.stringify({ text: `Platform issues: ${notification.totalFailed}` })
});
```

## Troubleshooting

### Cron not running?

```bash
# Check cron service
service cron status

# Check logs
tail -f /var/log/syslog | grep CRON

# Test cron job manually
cd /path/to/savevideospk && node monitor-with-deploy.js --auto-fix
```

### Deployment failing?

```bash
# Test SSH connection
ssh ubuntu@YOUR_SERVER_IP "echo 'Connected'"

# Test SCP
scp test.txt ubuntu@YOUR_SERVER_IP:~/

# Check VPS logs
ssh ubuntu@YOUR_SERVER_IP "pm2 logs server --lines 50"
```

### Dashboard not showing?

```bash
# Verify results file exists
ls -lh platform-test-results.json

# Verify dashboard accessible
curl http://localhost:3000/monitor-dashboard

# Run test to generate results
node monitor-with-deploy.js
```

## Security Notes

- Backups are created before any code modifications
- Auto-deploy requires SSH key authentication
- High-priority fixes only are auto-applied
- Low-priority fixes require manual review
- Rollback mechanism on deployment failure

## Disabling Monitoring

```bash
# Remove cron job
crontab -l | grep -v 'platform-monitor.js' | crontab -

# Verify removal
crontab -l
```

## Future Enhancements

- [ ] Email notifications on critical failures
- [ ] Slack/Discord webhook integration
- [ ] Machine learning to predict platform changes
- [ ] A/B testing for fixes before deployment
- [ ] Historical trend analysis
- [ ] Performance metrics tracking
- [ ] Cost tracking per platform
