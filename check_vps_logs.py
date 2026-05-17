#!/usr/bin/env python
# -*- coding: utf-8 -*-
import paramiko
import sys
import io

# Force stdout to use UTF-8
if sys.version_info[0] >= 3:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username=username, password=password, timeout=10, allow_agent=False, look_for_keys=False)

try:
    print("[1] Last 50 lines of app.log...")
    stdin, stdout, stderr = client.exec_command('tail -50 ~/savevideospk/logs/app.log 2>/dev/null || echo "No logs found"')
    print(stdout.read().decode('utf-8', errors='ignore'))

    print("\n[2] Check if yt-dlp is installed and working...")
    stdin, stdout, stderr = client.exec_command('yt-dlp --version')
    print(stdout.read().decode('utf-8', errors='ignore').strip())

    print("\n[3] Try to list Instagram formats...")
    stdin, stdout, stderr = client.exec_command('yt-dlp -f best --list-formats https://www.instagram.com/p/DTyHhCakgHd/ 2>&1 | head -20')
    print(stdout.read().decode('utf-8', errors='ignore'))

finally:
    client.close()
