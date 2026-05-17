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
    print("Checking last 50 lines of PM2 server logs...")
    stdin, stdout, stderr = client.exec_command('pm2 logs server --lines 50 --nostream 2>&1 | tail -50')
    output = stdout.read().decode('utf-8', errors='ignore')
    print(output)

finally:
    client.close()
