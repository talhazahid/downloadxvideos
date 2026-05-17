#!/usr/bin/env python
# -*- coding: utf-8 -*-
import requests
import json
import sys
import io

if sys.version_info[0] >= 3:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

url = "https://www.instagram.com/p/DTyHhCakgHd/"
server = "http://YOUR_SERVER_IP:3000"

print("[TEST] Instagram video info")
print(f"URL: {url}\n")

try:
    response = requests.post(
        f"{server}/api/video/info",
        json={"url": url},
        timeout=30
    )

    if response.status_code == 200:
        data = response.json()
        print("Title:", data.get('title', 'N/A'))
        print("Platform:", data.get('platform', 'N/A'))
        print("Duration:", data.get('duration', 'N/A'))
        print("\nFormats:")
        for i, fmt in enumerate(data.get('formats', [])[:5]):
            print(f"\n  Format {i}:")
            print(f"    Quality: {fmt.get('quality', 'N/A')}")
            print(f"    Format ID: {fmt.get('format_id', 'N/A')}")
            print(f"    Has direct_url: {bool(fmt.get('direct_url'))}")
            if fmt.get('direct_url'):
                print(f"    Direct URL: {fmt.get('direct_url')[:80]}...")
    else:
        print(f"HTTP {response.status_code}")
        print(response.text[:500])

except Exception as e:
    print(f"Error: {e}")
