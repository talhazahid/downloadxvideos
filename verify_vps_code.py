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
    # Check line 2274-2280 in server.js
    print("Checking server.js lines 2270-2280...")
    stdin, stdout, stderr = client.exec_command('sed -n "2270,2280p" ~/savevideospk/server.js')
    print(stdout.read().decode('utf-8', errors='ignore'))

finally:
    client.close()
