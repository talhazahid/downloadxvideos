#!/bin/bash
cd ~/savevideospk

# Load environment variables
if [ -f .env.monitor ]; then
    export $(grep -v '^#' .env.monitor | xargs)
fi

# Run the health monitor
node platform-health-monitor.js
