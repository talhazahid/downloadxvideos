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
    print("[1] Kill using fuser on port 3000...")
    stdin, stdout, stderr = client.exec_command('fuser -k 3000/tcp || echo "Port not in use"')
    time.sleep(3)

    print("[2] Verify port is free...")
    stdin, stdout, stderr = client.exec_command('netstat -tlnp | grep 3000 || echo "Port is free"')
    print(stdout.read().decode('utf-8', errors='ignore').strip()[:100])

    print("[3] Clear logs...")
    stdin, stdout, stderr = client.exec_command('> ~/savevideospk/logs/app.log')

    print("[4] Start server...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && node server.js > logs/app.log 2>&1 &')
    time.sleep(5)

    print("[5] Verify running...")
    stdin, stdout, stderr = client.exec_command('ps aux | grep "node server.js" | grep -v grep')
    print(stdout.read().decode('utf-8', errors='ignore').strip()[:150])

finally:
    client.close()
