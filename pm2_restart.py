#!/usr/bin/env python
# -*- coding: utf-8 -*-
import paramiko
import time
import sys
import io

if sys.version_info[0] >= 3:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username=username, password=password, timeout=10, allow_agent=False, look_for_keys=False)

try:
    print("[1] Stop server with pm2...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && pm2 stop server 2>/dev/null || echo "Not running yet"')
    time.sleep(2)

    print("[2] Delete pm2 process...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && pm2 delete server 2>/dev/null || echo "Not in pm2"')
    time.sleep(2)

    print("[3] Kill all node processes...")
    stdin, stdout, stderr = client.exec_command('pkill -9 -f "node" || true')
    time.sleep(3)

    print("[4] Start with pm2...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && pm2 start server.js --name "server" --watch false 2>&1 | head -10')
    print(stdout.read().decode('utf-8', errors='ignore').strip())
    time.sleep(5)

    print("[5] Show pm2 status...")
    stdin, stdout, stderr = client.exec_command('pm2 list 2>&1 | head -20')
    print(stdout.read().decode('utf-8', errors='ignore').strip())

finally:
    client.close()
