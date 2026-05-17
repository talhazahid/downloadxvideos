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
    print("="*70)
    print("FINDING TWITTER VS INSTAGRAM FILES")
    print("="*70)

    # Find recent Twitter files
    print("\n[1] Recent Twitter files:")
    stdin, stdout, stderr = client.exec_command('find ~/savevideospk/downloads -name "*.mp4" -mtime -1 -exec ls -lh {} \\; 2>/dev/null | grep -i twitter | head -5')
    twitter_files = stdout.read().decode('utf-8', errors='ignore')
    if twitter_files:
        print(twitter_files)
    else:
        print("No Twitter files found")

    # Find recent Instagram files
    print("\n[2] Recent Instagram files:")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk/downloads && ls -lh *well*.mp4 2>/dev/null | head -3')
    instagram_files = stdout.read().decode('utf-8', errors='ignore')
    print(instagram_files)

    print("\n" + "="*70)
    print("DETAILED ENCODING COMPARISON")
    print("="*70)

    # Get detailed ffprobe for Twitter
    print("\n[TWITTER VIDEO ANALYSIS]")
    stdin, stdout, stderr = client.exec_command('''
cd ~/savevideospk/downloads
TWITTER_FILE=$(find . -name "*.mp4" -mtime -1 -exec ls -t {} \\; 2>/dev/null | grep -i twitter | head -1)
if [ -n "$TWITTER_FILE" ]; then
    echo "File: $TWITTER_FILE"
    ls -lh "$TWITTER_FILE"
    echo ""
    echo "Detailed codec info:"
    ffprobe -v error -show_entries stream=codec_name,codec_type,profile,level,pix_fmt,r_frame_rate,bit_rate,sample_rate,channels -show_entries format=format_name,duration,size,bit_rate -of default=noprint_wrappers=1 "$TWITTER_FILE" 2>&1
else
    echo "No Twitter file found"
fi
''')
    print(stdout.read().decode('utf-8', errors='ignore'))

    # Get detailed ffprobe for Instagram
    print("\n" + "="*70)
    print("[INSTAGRAM VIDEO ANALYSIS]")
    stdin, stdout, stderr = client.exec_command('''
cd ~/savevideospk/downloads
INSTAGRAM_FILE=$(ls -t *well*.mp4 2>/dev/null | head -1)
if [ -n "$INSTAGRAM_FILE" ]; then
    echo "File: $INSTAGRAM_FILE"
    ls -lh "$INSTAGRAM_FILE"
    echo ""
    echo "Detailed codec info:"
    ffprobe -v error -show_entries stream=codec_name,codec_type,profile,level,pix_fmt,r_frame_rate,bit_rate,sample_rate,channels -show_entries format=format_name,duration,size,bit_rate -of default=noprint_wrappers=1 "$INSTAGRAM_FILE" 2>&1
else
    echo "No Instagram file found"
fi
''')
    print(stdout.read().decode('utf-8', errors='ignore'))

finally:
    client.close()
