#!/bin/bash

# Setup Cronjob for Platform Health Monitor
# This script adds a daily cronjob to run the health check

echo "═══════════════════════════════════════════════════"
echo "  Setup Daily Cronjob - SaveVideosPK Monitor"
echo "═══════════════════════════════════════════════════"
echo ""

# Get the current directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MONITOR_SCRIPT="$SCRIPT_DIR/platform-health-monitor.js"

# Check if monitor script exists
if [ ! -f "$MONITOR_SCRIPT" ]; then
    echo "❌ Error: platform-health-monitor.js not found"
    exit 1
fi

echo "📁 Project directory: $SCRIPT_DIR"
echo "📄 Monitor script: $MONITOR_SCRIPT"
echo ""

# Create cron job entry
# Runs daily at 9 AM
CRON_TIME="0 9 * * *"  # Minute Hour Day Month DayOfWeek
CRON_JOB="$CRON_TIME cd $SCRIPT_DIR && /usr/bin/node $MONITOR_SCRIPT >> $SCRIPT_DIR/logs/cron.log 2>&1"

echo "⏰ Scheduled time: Daily at 9:00 AM"
echo ""
echo "Cron entry:"
echo "$CRON_JOB"
echo ""

# Ask for confirmation
read -p "Do you want to add this cronjob? (y/n): " -n 1 -r
echo ""

if [[ $REPLY =~ ^[Yy]$ ]]; then
    # Create logs directory if it doesn't exist
    mkdir -p "$SCRIPT_DIR/logs"

    # Add cron job
    (crontab -l 2>/dev/null | grep -v "platform-health-monitor.js"; echo "$CRON_JOB") | crontab -

    if [ $? -eq 0 ]; then
        echo "✅ Cronjob added successfully!"
        echo ""
        echo "To view your crontabs:"
        echo "  crontab -l"
        echo ""
        echo "To edit crontabs:"
        echo "  crontab -e"
        echo ""
        echo "To remove this cronjob:"
        echo "  crontab -e  (then delete the line containing platform-health-monitor.js)"
        echo ""
        echo "To test the monitor now:"
        echo "  node $MONITOR_SCRIPT"
        echo ""
    else
        echo "❌ Failed to add cronjob"
        exit 1
    fi
else
    echo "❌ Cronjob setup cancelled"
    exit 0
fi

echo "═══════════════════════════════════════════════════"
echo "  Setup Complete!"
echo "═══════════════════════════════════════════════════"
