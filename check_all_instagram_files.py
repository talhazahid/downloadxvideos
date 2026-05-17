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
    print("Checking ALL Instagram files in downloads directory...")
    stdin, stdout, stderr = client.exec_command('ls -lh ~/savevideospk/downloads/*.mp4 2>/dev/null | grep -E "well_well|Video_by" | tail -20')
    output = stdout.read().decode('utf-8', errors='ignore')

    if output:
        print(output)

        # Count files by size
        print("\n" + "="*60)
        stdin, stdout, stderr = client.exec_command('ls -lh ~/savevideospk/downloads/*.mp4 2>/dev/null | grep -E "well_well|Video_by" | awk \'{print $5}\' | sort | uniq -c')
        print("File size distribution:")
        print(stdout.read().decode('utf-8', errors='ignore'))
    else:
        print("No files found")

    print("\n" + "="*60)
    print("Checking the LATEST created file...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk/downloads && ls -lt *.mp4 2>/dev/null | head -1')
    latest = stdout.read().decode('utf-8', errors='ignore').strip()
    if latest:
        print(latest)

        # Get the filename
        filename = latest.split()[-1]
        print(f"\nChecking encoding of: {filename}")
        stdin, stdout, stderr = client.exec_command(f'cd ~/savevideospk/downloads && ffprobe -v error -show_entries format=size,duration -show_entries stream=codec_name,bit_rate -of default=noprint_wrappers=1:nokey=1 "{filename}" 2>&1 | head -10')
        print(stdout.read().decode('utf-8', errors='ignore'))

finally:
    client.close()
