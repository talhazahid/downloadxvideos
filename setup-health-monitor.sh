#!/bin/bash

##############################################################################
# Setup Script for Platform Health Monitor
# Configures daily cron job to monitor all 8 platforms
##############################################################################

echo "═══════════════════════════════════════════════════"
echo "  SaveVideosPK - Platform Health Monitor Setup"
echo "═══════════════════════════════════════════════════"
echo ""

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Get the script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Check if Node.js is installed
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js is not installed${NC}"
    exit 1
fi

# Check if nodemailer is installed
echo "📦 Checking dependencies..."
if ! node -e "require('nodemailer')" 2>/dev/null; then
    echo "Installing nodemailer..."
    npm install nodemailer --save
fi

if ! node -e "require('axios')" 2>/dev/null; then
    echo "Installing axios..."
    npm install axios --save
fi

echo -e "${GREEN}✅ Dependencies installed${NC}"
echo ""

# Create .env file for SMTP configuration
ENV_FILE="$SCRIPT_DIR/.env.monitor"

if [ ! -f "$ENV_FILE" ]; then
    echo "📝 Creating SMTP configuration file..."
    cat > "$ENV_FILE" << 'EOF'
# SMTP Configuration for Platform Health Monitor
# Gmail App Password Setup:
# 1. Go to https://myaccount.google.com/security
# 2. Enable 2-Step Verification
# 3. Go to https://myaccount.google.com/apppasswords
# 4. Create an app password for "Mail"
# 5. Use that password below (remove spaces)

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password-here

# Server URL (use VPS IP for production)
MONITOR_SERVER_URL=http://localhost:3000

# Email settings
EMAIL_FROM=noreply@savevideospk.com
EOF
    echo -e "${YELLOW}⚠️  Please edit $ENV_FILE and add your Gmail credentials${NC}"
    echo ""
fi

# Make the monitor script executable
chmod +x "$SCRIPT_DIR/platform-health-monitor.js"
echo -e "${GREEN}✅ Made monitor script executable${NC}"

# Create logs directory
mkdir -p "$SCRIPT_DIR/logs"
echo -e "${GREEN}✅ Created logs directory${NC}"

# Set up cron job
echo ""
echo "⏰ Setting up daily cron job..."
echo "   Default: 2 AM daily"
echo ""
echo "Choose cron schedule:"
echo "  1) 2:00 AM daily (recommended)"
echo "  2) 8:00 AM daily"
echo "  3) Every 6 hours"
echo "  4) Custom"
read -p "Enter choice [1-4]: " choice

case $choice in
    1)
        CRON_SCHEDULE="0 2 * * *"
        CRON_DESC="2:00 AM daily"
        ;;
    2)
        CRON_SCHEDULE="0 8 * * *"
        CRON_DESC="8:00 AM daily"
        ;;
    3)
        CRON_SCHEDULE="0 */6 * * *"
        CRON_DESC="Every 6 hours"
        ;;
    4)
        read -p "Enter cron schedule (e.g., '0 2 * * *'): " CRON_SCHEDULE
        CRON_DESC="Custom schedule"
        ;;
    *)
        CRON_SCHEDULE="0 2 * * *"
        CRON_DESC="2:00 AM daily (default)"
        ;;
esac

# Create cron job command
CRON_CMD="cd $SCRIPT_DIR && export \$(cat .env.monitor | xargs) && node platform-health-monitor.js >> logs/cron.log 2>&1"
CRON_ENTRY="$CRON_SCHEDULE $CRON_CMD"

# Check if cron job already exists
if crontab -l 2>/dev/null | grep -q "platform-health-monitor.js"; then
    echo -e "${YELLOW}⚠️  Cron job already exists. Updating...${NC}"
    # Remove old entry
    crontab -l 2>/dev/null | grep -v "platform-health-monitor.js" | crontab -
fi

# Add new cron job
(crontab -l 2>/dev/null; echo "$CRON_ENTRY") | crontab -

echo -e "${GREEN}✅ Cron job installed: $CRON_DESC${NC}"
echo ""

# Test the monitor (dry run)
echo "🧪 Running test check..."
echo ""
export $(cat "$ENV_FILE" | grep -v '^#' | xargs)
node "$SCRIPT_DIR/platform-health-monitor.js"
TEST_EXIT_CODE=$?

echo ""
echo "═══════════════════════════════════════════════════"
echo "                  SETUP COMPLETE"
echo "═══════════════════════════════════════════════════"
echo ""
echo "📋 Summary:"
echo "  • Cron Schedule: $CRON_DESC"
echo "  • Log File: $SCRIPT_DIR/logs/platform-health.log"
echo "  • Cron Log: $SCRIPT_DIR/logs/cron.log"
echo "  • Config File: $ENV_FILE"
echo "  • Test Result: $([ $TEST_EXIT_CODE -eq 0 ] && echo -e "${GREEN}PASSED${NC}" || echo -e "${RED}FAILED${NC}")"
echo ""
echo "📝 Next Steps:"
echo "  1. Edit $ENV_FILE with your Gmail app password"
echo "  2. Run: source .env.monitor && node platform-health-monitor.js (to test)"
echo "  3. Check cron: crontab -l"
echo "  4. View logs: tail -f logs/platform-health.log"
echo ""
echo "🔧 Cron Management:"
echo "  • View jobs: crontab -l"
echo "  • Edit jobs: crontab -e"
echo "  • Remove jobs: crontab -l | grep -v platform-health-monitor.js | crontab -"
echo ""
