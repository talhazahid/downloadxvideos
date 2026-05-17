#!/bin/bash

##############################################################################
# Quick Test Script for Platform Health Monitor
# Tests the monitoring system without sending emails
##############################################################################

echo "🧪 Testing Platform Health Monitor..."
echo ""

# Get script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Load environment if exists
if [ -f ".env.monitor" ]; then
    export $(cat .env.monitor | grep -v '^#' | xargs)
fi

# Disable email for testing (set empty SMTP credentials)
export SMTP_USER=""
export SMTP_PASS=""

# Run the monitor
node platform-health-monitor.js

echo ""
echo "✅ Test complete. Check output above for results."
echo "   (No email sent during test)"
