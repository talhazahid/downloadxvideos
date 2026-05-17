#!/usr/bin/env python3
"""
Kuaishou Video Downloader
Downloads videos from Kuaishou.com
"""

import sys
import json
import subprocess
import os
import re
from urllib.parse import quote

def extract_video_id(url):
    """Extract video ID from Kuaishou URL"""
    match = re.search(r'(?:f/|video/)([a-zA-Z0-9]+)', url)
    if match:
        return match.group(1)
    return None

def download_kuaishou(url, output_file):
    """
    Download Kuaishou video using ffmpeg
    """
    try:
        # Try using yt-dlp with specific options for Kuaishou
        print(f"Attempting to download from: {url}", file=sys.stderr)

        # yt-dlp command for Kuaishou
        cmd = [
            'yt-dlp',
            '-f', 'bestvideo+bestaudio/best',
            '--merge-output-format', 'mp4',
            '-o', output_file,
            url
        ]

        print(f"Running command: {' '.join(cmd)}", file=sys.stderr)
        result = subprocess.run(cmd, capture_output=True, text=True)

        if result.returncode != 0:
            print(f"yt-dlp error: {result.stderr}", file=sys.stderr)
            return False

        if os.path.exists(output_file):
            size = os.path.getsize(output_file)
            print(f"Success: Downloaded {size} bytes", file=sys.stderr)
            return True
        else:
            print("Error: Output file not created", file=sys.stderr)
            return False

    except Exception as e:
        print(f"Exception: {str(e)}", file=sys.stderr)
        return False

if __name__ == '__main__':
    if len(sys.argv) < 3:
        print("Usage: python3 kuaishou_downloader.py <URL> <output_file>")
        sys.exit(1)

    url = sys.argv[1]
    output_file = sys.argv[2]

    success = download_kuaishou(url, output_file)
    sys.exit(0 if success else 1)
