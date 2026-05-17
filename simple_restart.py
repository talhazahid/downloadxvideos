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
    # Kill old process
    print("Killing old server process...")
    stdin, stdout, stderr = client.exec_command('pkill -9 -f "node server.js"; sleep 2')
    time.sleep(3)

    # Start new server
    print("Starting new server...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && nohup node server.js > logs/app.log 2>&1 &')
    time.sleep(3)

    # Check if running
    print("Verifying server is running...")
    stdin, stdout, stderr = client.exec_command('pgrep -f "node server.js" && echo "Server is running" || echo "Server failed to start"')
    print(stdout.read().decode('utf-8', errors='ignore').strip())

    print("✅ Done!")

except Exception as e:
    print(f"Error: {e}")

finally:
    client.close()
