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
    # Test the exact command we're using now
    print("[Test 1] Current format (no codec filter)...")
    cmd = 'yt-dlp --impersonate chrome -f "bestvideo[height=720]+bestaudio/bestvideo[height<=720]+bestaudio/best[height<=720]" --no-warnings https://www.instagram.com/p/DTyHhCakgHd/ 2>&1 | head -30'
    stdin, stdout, stderr = client.exec_command(cmd)
    print(stdout.read().decode('utf-8', errors='ignore'))

    print("\n[Test 2] Old format (with H.264 requirement)...")
    cmd = 'yt-dlp --impersonate chrome -f "bestvideo[height=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=720]+bestaudio/best[height<=720]" --no-warnings https://www.instagram.com/p/DTyHhCakgHd/ 2>&1 | head -30'
    stdin, stdout, stderr = client.exec_command(cmd)
    print(stdout.read().decode('utf-8', errors='ignore'))

    print("\n[Test 3] Simple best format...")
    cmd = 'yt-dlp --impersonate chrome -f best --no-warnings https://www.instagram.com/p/DTyHhCakgHd/ 2>&1 | head -30'
    stdin, stdout, stderr = client.exec_command(cmd)
    print(stdout.read().decode('utf-8', errors='ignore'))

finally:
    client.close()
