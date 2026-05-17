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
    print("[1] Removing the old 15M file...")
    stdin, stdout, stderr = client.exec_command('rm -f ~/savevideospk/downloads/Video_by_well_well_wellll_1.mp4')
    print("Done")

    print("\n[2] Clearing all old well_well files (keep only latest)...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk/downloads && ls -t Video_by_well_well*.mp4 2>/dev/null | tail -n +2 | xargs rm -f')
    print("Done")

    print("\n[3] Remaining files:")
    stdin, stdout, stderr = client.exec_command('ls -lh ~/savevideospk/downloads/Video_by*.mp4 2>/dev/null')
    print(stdout.read().decode('utf-8', errors='ignore'))

finally:
    client.close()
