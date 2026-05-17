#!/usr/bin/env python
# -*- coding: utf-8 -*-
import requests
import sys
import io

# Force stdout to use UTF-8
if sys.version_info[0] >= 3:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# Instagram URL to test
url = "https://www.instagram.com/p/DTyHhCakgHd/"
server = "http://YOUR_SERVER_IP:3000"

print(f"[TEST] Instagram download test")
print(f"URL: {url}")
print(f"Server: {server}")

# First, get video info
print("\n[1] Fetching video info...")
try:
    info_response = requests.get(
        f"{server}/api/info",
        params={"url": url},
        timeout=30
    )
    print(f"Status: {info_response.status_code}")
    info_data = info_response.json()
    print(f"Title: {info_data.get('title', 'N/A')}")
    print(f"Duration: {info_data.get('duration', 'N/A')}")
    print(f"Formats available: {len(info_data.get('formats', []))}")
except Exception as e:
    print(f"Error: {e}")

# Now download the video
print("\n[2] Starting download (async)...")
try:
    download_response = requests.post(
        f"{server}/api/video/download",
        json={
            "url": url,
            "async": True
        },
        timeout=30
    )
    print(f"Status: {download_response.status_code}")
    download_data = download_response.json()
    print(f"Download ID: {download_data.get('downloadId', 'N/A')}")

    if download_data.get('success'):
        download_id = download_data['downloadId']

        # Poll for progress
        print("\n[3] Waiting for download to complete...")
        import time
        max_wait = 120  # 2 minutes max
        start_time = time.time()

        while time.time() - start_time < max_wait:
            progress_response = requests.get(
                f"{server}/api/video/progress/{download_id}",
                timeout=30
            )
            progress_data = progress_response.json()
            progress = progress_data.get('progress', 0)
            status = progress_data.get('status', 'unknown')

            print(f"Progress: {progress}% - Status: {status}")

            if status == 'completed':
                print("\n[SUCCESS] Download completed!")
                print(f"Filename: {progress_data.get('filename', 'N/A')}")
                print(f"Size: {progress_data.get('size', 'N/A')}")
                print(f"Size (bytes): {progress_data.get('size_bytes', 'N/A')}")
                break
            elif status == 'error':
                print(f"[ERROR] {progress_data.get('error', 'Unknown error')}")
                break

            time.sleep(2)
        else:
            print("[TIMEOUT] Download took too long")
    else:
        print(f"[ERROR] {download_data.get('error', 'Unknown error')}")

except Exception as e:
    print(f"Error: {e}")
    import traceback
    traceback.print_exc()

print("\nTest complete.")
