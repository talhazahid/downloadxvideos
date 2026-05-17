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
    print("[1] Kill PM2 and all Node processes...")
    stdin, stdout, stderr = client.exec_command('pm2 delete all && killall -9 node 2>/dev/null; sleep 3')
    time.sleep(5)

    print("[2] Clear port 3000...")
    stdin, stdout, stderr = client.exec_command('fuser -k 3000/tcp 2>/dev/null || true')
    time.sleep(2)

    print("[3] Start fresh server with PM2...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && pm2 start server.js --name "server" 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore')
    print(output[:300])
    time.sleep(5)

    print("[4] Verify server is running...")
    stdin, stdout, stderr = client.exec_command('pm2 list | grep server')
    output = stdout.read().decode('utf-8', errors='ignore').strip()
    if 'online' in output:
        print("[OK] Server is online")
        print(output)
    else:
        print("[ERROR] Server not running properly")
        print(output)

finally:
    client.close()
