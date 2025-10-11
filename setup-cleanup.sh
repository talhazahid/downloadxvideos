#!/bin/bash
# Setup automatic cleanup cron job

set -e

echo "Setting up automatic file cleanup..."

# Add cron job to cleanup old files (older than 60 minutes)
(crontab -l 2>/dev/null; echo "0 * * * * find /home/ubuntu/savevideospk/downloads -type f -mmin +60 -delete") | crontab -

# Also add a daily cleanup for logs
(crontab -l 2>/dev/null; echo "0 0 * * * find /home/ubuntu/savevideospk/logs -type f -mtime +7 -delete") | crontab -

echo "Cleanup cron jobs configured:"
crontab -l

echo "Done! Files will be automatically deleted after 1 hour."
