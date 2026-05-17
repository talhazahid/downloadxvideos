#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import paramiko
import time
import sys

# Fix Windows console encoding
if sys.platform == 'win32':
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'

print(">> Deploying WhatsApp monitoring to VPS...")
print("="*60)

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

try:
    print("\n[1/6] Connecting to VPS...")
    client.connect(host, username=username, password=password, timeout=15, allow_agent=False, look_for_keys=False)
    print(">> Connected to", host)

    # Pull latest code
    print("\n[2/6] Pulling latest code from GitHub...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && git pull 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore').strip()
    print(output[:500] if output else ">> Code up to date")

    # Update .env with WhatsApp phone
    print("\n[3/6] Updating .env configuration...")
    stdin, stdout, stderr = client.exec_command('''cd ~/savevideospk && grep -q "WHATSAPP_PHONE" .env || echo "
# Domain
DOMAIN=https://savevideoz.com

# Platform Health Monitor
MONITOR_SERVER_URL=https://savevideoz.com

# WhatsApp Alerts
WHATSAPP_PHONE=+923213505587
WHATSAPP_QR_PORT=8080" >> .env''')
    stdout.read()
    print(">> Environment configured")

    # Install dependencies
    print("\n[4/6] Installing npm dependencies (this may take a minute)...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && npm install 2>&1')
    stdout.channel.recv_exit_status()  # Wait for completion
    print(">> Dependencies installed")

    # Restart server
    print("\n[5/6] Restarting server with PM2...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && pm2 restart server 2>/dev/null || pm2 start server.js --name server 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore').strip()
    print(output[:300] if output else ">> Server restarted")
    time.sleep(3)

    # Check status
    print("\n[6/6] Checking server status...")
    stdin, stdout, stderr = client.exec_command('pm2 list 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore').strip()
    print(output[:400])

    print("\n" + "="*60)
    print(">> DEPLOYMENT COMPLETE!")
    print("="*60)
    print("\nNext step: Set up WhatsApp authentication")
    print("\nSSH to VPS and run:")
    print("  ssh ubuntu@YOUR_SERVER_IP")
    print("  cd ~/savevideospk")
    print("  node setup-whatsapp.js")
    print("\nThen open in browser:")
    print("  https://savevideoz.com/whatsapp-setup")
    print("\nAnd scan the QR code with your phone!")
    print("\nAfter that, set up the cronjob:")
    print("  chmod +x setup-cronjob.sh")
    print("  ./setup-cronjob.sh")
    print()

except Exception as e:
    print(f"\n>> Error: {e}")
    import traceback
    traceback.print_exc()

finally:
    client.close()
    print("\nConnection closed")
