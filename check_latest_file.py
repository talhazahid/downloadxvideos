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
    print("Checking files created in the last 5 minutes...")
    stdin, stdout, stderr = client.exec_command('find ~/savevideospk/downloads -name "*.mp4" -mmin -5 -exec ls -lh {} \\; 2>/dev/null')
    output = stdout.read().decode('utf-8', errors='ignore')

    if output:
        print(output)

        print("\n" + "="*60)
        print("Checking encoding of the most recent file...")
        stdin, stdout, stderr = client.exec_command('cd ~/savevideospk/downloads && ls -t *.mp4 2>/dev/null | head -1 | xargs -I {} sh -c \'echo "File: {}" && ffprobe -v error -show_entries stream=codec_name,bit_rate -show_entries format=size -of default=noprint_wrappers=1:nokey=1 "{}" 2>&1\'')
        print(stdout.read().decode('utf-8', errors='ignore'))
    else:
        print("No recent files found")

finally:
    client.close()
