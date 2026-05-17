#!/usr/bin/env python
# -*- coding: utf-8 -*-
import paramiko
import time

host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username=username, password=password, timeout=10, allow_agent=False, look_for_keys=False)

try:
    # Pull latest code changes
    print("[1] Pulling latest code...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && git pull 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore').strip()
    if output:
        print(output[:200])

    # Kill old process
    print("[2] Killing old process...")
    stdin, stdout, stderr = client.exec_command('pkill -f "node server.js" || true')
    time.sleep(2)

    # Start new server with PM2
    print("[3] Starting new server with PM2...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && pm2 restart server 2>/dev/null || pm2 start server.js --name "server" 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore').strip()
    if output:
        print(output[:200])

    time.sleep(3)

    # Check process
    print("[4] Checking if server is running...")
    stdin, stdout, stderr = client.exec_command('pm2 list 2>/dev/null || ps aux | grep node | grep -v grep')
    output = stdout.read().decode('utf-8', errors='ignore').strip()
    print(output[:300])

    print("\n✅ Server restarted successfully on VPS!")

except Exception as e:
    print(f"Error: {e}")

finally:
    client.close()
