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
    print("[1] Killing all Node processes...")
    stdin, stdout, stderr = client.exec_command('killall -9 node || true')
    time.sleep(2)

    print("[2] Checking port 3000...")
    stdin, stdout, stderr = client.exec_command('lsof -i :3000 || echo "Port is free"')
    print(stdout.read().decode('utf-8', errors='ignore').strip()[:100])

    print("[3] Clearing logs...")
    stdin, stdout, stderr = client.exec_command('> ~/savevideospk/logs/app.log')

    print("[4] Starting fresh server...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && nohup node server.js > logs/app.log 2>&1 &')
    time.sleep(5)

    print("[5] Verifying...")
    stdin, stdout, stderr = client.exec_command('pgrep -f "node server.js" | head -1')
    pid = stdout.read().decode('utf-8', errors='ignore').strip()
    if pid:
        print(f"[OK] Server running (PID: {pid})")
    else:
        print("[FAIL] Server did not start")

finally:
    client.close()
