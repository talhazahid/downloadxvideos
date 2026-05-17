#!/usr/bin/env python
# -*- coding: utf-8 -*-
import paramiko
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
    print("Checking PM2 server logs for scraping error...")
    stdin, stdout, stderr = client.exec_command('pm2 logs server --lines 100 2>&1 | grep -A5 -B5 "Instagram\|HTML scraping\|Step 1\|Step 2" | tail -80')
    output = stdout.read().decode('utf-8', errors='ignore')
    print(output)

finally:
    client.close()
