#!/usr/bin/env python
# -*- coding: utf-8 -*-
import requests
import time
import sys
import io

if sys.version_info[0] >= 3:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

url = "https://www.instagram.com/p/DTyHhCakgHd/"
server = "http://YOUR_SERVER_IP:3000"

print("[TEST] Simulating web interface flow")
print(f"URL: {url}\n")

try:
    # Step 1: Get video info (what the web interface does first)
    print("[1] Getting video info...")
    info_response = requests.post(
        f"{server}/api/video/info",
        json={"url": url},
        timeout=30
    )

    if info_response.status_code != 200:
        print(f"[ERROR] Info request failed: {info_response.status_code}")
        print(info_response.text[:500])
        sys.exit(1)

    info_data = info_response.json()
    print(f"Title: {info_data.get('title', 'N/A')}")
    print(f"Platform: {info_data.get('platform', 'N/A')}")
    print(f"Formats: {len(info_data.get('formats', []))}")

    if not info_data.get('formats'):
        print("[ERROR] No formats available")
        sys.exit(1)

    # Get the first format
    selected_format = info_data['formats'][0]
    print(f"\nSelected format:")
    print(f"  Quality: {selected_format.get('quality', 'N/A')}")
    print(f"  Format ID: {selected_format.get('format_id', 'N/A')}")
    print(f"  Has direct_url: {bool(selected_format.get('direct_url'))}")

    # Step 2: Download (what the web interface does)
    print("\n[2] Starting download (async=true, simulating web interface)...")

    payload = {
        "url": url,
        "format_id": selected_format.get('format_id'),
        "quality": selected_format.get('quality'),
        "async": True
    }

    # Add direct_url if available (like the web interface does)
    if selected_format.get('direct_url'):
        payload['direct_url'] = selected_format['direct_url']
        print("  Using direct_url from format")

    download_response = requests.post(
        f"{server}/api/video/download",
        json=payload,
        timeout=60
    )

    if download_response.status_code != 200:
        print(f"[ERROR] Download request failed: {download_response.status_code}")
        print(download_response.text[:500])
        sys.exit(1)

    download_data = download_response.json()

    if not download_data.get('success'):
        print(f"[ERROR] {download_data.get('error', 'Unknown error')}")
        sys.exit(1)

    download_id = download_data['downloadId']
    print(f"Download ID: {download_id}")

    # Step 3: Poll for progress
    print("\n[3] Polling for progress...")
    max_wait = 120
    start_time = time.time()

    while time.time() - start_time < max_wait:
        try:
            progress_response = requests.get(
                f"{server}/api/video/progress/{download_id}",
                timeout=10
            )

            if progress_response.status_code == 200:
                progress_data = progress_response.json()
                progress = progress_data.get('progress', 0)
                status = progress_data.get('status', 'unknown')

                print(f"  Progress: {progress}% - Status: {status}")

                if status == 'completed':
                    print(f"\n[SUCCESS] Download completed!")
                    print(f"  Filename: {progress_data.get('filename', 'N/A')}")
                    print(f"  Size: {progress_data.get('size', 'N/A')}")
                    print(f"  Download URL: {progress_data.get('downloadUrl', 'N/A')}")
                    break
                elif status == 'error':
                    print(f"\n[ERROR] {progress_data.get('error', 'Unknown error')}")
                    break

        except Exception as e:
            print(f"  Poll error: {e}")

        time.sleep(2)
    else:
        print("\n[TIMEOUT] Download took too long")

except Exception as e:
    print(f"[ERROR] {e}")
    import traceback
    traceback.print_exc()
