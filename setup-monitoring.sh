#!/bin/bash
# Setup automated platform monitoring with cron

echo "=== Platform Monitor Setup ==="

# Install dependencies
echo "Installing dependencies..."
npm install axios node-fetch

# Create logs directory
mkdir -p logs

# Setup cron job (runs every 6 hours)
CRON_JOB="0 */6 * * * cd $(pwd) && node platform-monitor.js --auto-fix >> logs/monitor-cron.log 2>&1"

# Check if cron job already exists
if crontab -l 2>/dev/null | grep -q "platform-monitor.js"; then
    echo "Cron job already exists. Updating..."
    (crontab -l 2>/dev/null | grep -v "platform-monitor.js") | crontab -
fi

# Add new cron job
echo "Adding cron job to run every 6 hours..."
(crontab -l 2>/dev/null; echo "$CRON_JOB") | crontab -

echo ""
echo "✓ Setup complete!"
echo ""
echo "Cron job installed: Runs every 6 hours"
echo "Logs: logs/monitor-cron.log"
echo "Results: platform-test-results.json"
echo ""
echo "To test manually:"
echo "  node platform-monitor.js              # Test only (no auto-fix)"
echo "  node platform-monitor.js --auto-fix   # Test and auto-fix issues"
echo ""
echo "To view cron jobs:"
echo "  crontab -l"
echo ""
echo "To remove monitoring:"
echo "  crontab -l | grep -v 'platform-monitor.js' | crontab -"
