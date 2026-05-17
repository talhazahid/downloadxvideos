#!/usr/bin/env python
# -*- coding: utf-8 -*-
import requests
import sys
import io

if sys.version_info[0] >= 3:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

server = "http://YOUR_SERVER_IP:3000"
filename = "Video_by_well_well_wellll_4.mp4"
download_id = "42e346d9-7427-4a8b-a923-2b57c60adc49"

# Test the download URL format
download_url = f"{server}/api/download/{download_id}/{filename}"

print(f"[TEST] Testing download URL")
print(f"URL: {download_url}\n")

try:
    # HEAD request to check if file exists
    response = requests.head(download_url, timeout=10)
    print(f"Status Code: {response.status_code}")
    print(f"Content-Length: {response.headers.get('Content-Length', 'N/A')}")
    print(f"Content-Type: {response.headers.get('Content-Type', 'N/A')}")

    if response.status_code == 200:
        content_length = int(response.headers.get('Content-Length', 0))
        size_mb = content_length / (1024 * 1024)
        print(f"\n[SUCCESS] File is downloadable!")
        print(f"Size: {size_mb:.2f} MB")
    else:
        print(f"\n[ERROR] File not accessible")

except Exception as e:
    print(f"[ERROR] {e}")
