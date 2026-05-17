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
    print("Checking downloaded Instagram files...")
    stdin, stdout, stderr = client.exec_command('ls -lh ~/savevideospk/downloads/ | grep "well_well" | tail -5')
    output = stdout.read().decode('utf-8', errors='ignore')

    if output:
        print("Recent Instagram downloads:")
        print(output)
    else:
        print("No files found")

    print("\nChecking file encoding with ffprobe...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk/downloads && ls -t *well_well*.mp4 2>/dev/null | head -1 | xargs -I {} ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height -select_streams a:0 -show_entries stream=codec_name,bit_rate -of default=noprint_wrappers=1 "{}" 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore')

    if output:
        print(output)

finally:
    client.close()
