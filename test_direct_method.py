#!/usr/bin/env python
# -*- coding: utf-8 -*-
import requests
import sys
import io

if sys.version_info[0] >= 3:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Use HTML scraping method - this doesn't go through async
url = "https://www.instagram.com/p/DTyHhCakgHd/"
server = "http://YOUR_SERVER_IP:3000"

print("[TEST] Direct Instagram download (synchronous, HTML scraping method)")
print(f"URL: {url}")

try:
    # Get video info first
    print("\n[1] Getting video info...")
    info_response = requests.get(
        f"{server}/api/info",
        params={"url": url},
        timeout=30
    )
    if info_response.status_code == 200:
        info_data = info_response.json()
        print(f"Formats available: {len(info_data.get('formats', []))}")
        if info_data.get('formats'):
            for fmt in info_data.get('formats', [])[:3]:
                print(f"  - {fmt.get('quality')} (direct_url available: {bool(fmt.get('direct_url'))})")

    # Download with direct_url (synchronous)
    print("\n[2] Downloading with direct_url (synchronous, HTML scraping)...")
    download_response = requests.post(
        f"{server}/api/video/download",
        json={"url": url, "async": False},
        timeout=600
    )

    if download_response.status_code == 200:
        download_data = download_response.json()
        if download_data.get('success'):
            print(f"[SUCCESS] Download completed!")
            print(f"Filename: {download_data.get('filename', 'N/A')}")
            print(f"Size: {download_data.get('size', 'N/A')}")
            print(f"Size (bytes): {download_data.get('size_bytes', 'N/A')}")
        else:
            print(f"[ERROR] {download_data.get('error', 'Unknown error')}")
    else:
        print(f"HTTP {download_response.status_code}")
        print(download_response.text[:200])

except Exception as e:
    print(f"Error: {e}")
