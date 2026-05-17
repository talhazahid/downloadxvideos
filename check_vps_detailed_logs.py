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
    print("Last 100 lines of app.log...")
    stdin, stdout, stderr = client.exec_command('tail -100 ~/savevideospk/logs/app.log 2>/dev/null')
    lines = stdout.read().decode('utf-8', errors='ignore').split('\n')
    # Show last 50 lines
    for line in lines[-50:]:
        if line.strip():
            print(line)

finally:
    client.close()
