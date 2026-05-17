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

print("[FRESH DOWNLOAD TEST]")
print(f"URL: {url}\n")

try:
    # Get video info
    info_response = requests.post(
        f"{server}/api/video/info",
        json={"url": url},
        timeout=30
    )

    if info_response.status_code != 200:
        print(f"[ERROR] Info request failed")
        sys.exit(1)

    info_data = info_response.json()
    selected_format = info_data['formats'][0]

    # Start download
    payload = {
        "url": url,
        "format_id": selected_format.get('format_id'),
        "quality": selected_format.get('quality'),
        "async": True
    }

    if selected_format.get('direct_url'):
        payload['direct_url'] = selected_format['direct_url']

    download_response = requests.post(
        f"{server}/api/video/download",
        json=payload,
        timeout=60
    )

    if download_response.status_code != 200:
        print(f"[ERROR] Download failed")
        sys.exit(1)

    download_data = download_response.json()
    download_id = download_data['downloadId']

    print(f"Download ID: {download_id}")
    print("Waiting for completion...")

    # Poll for completion
    for i in range(60):
        time.sleep(2)
        progress_response = requests.get(
            f"{server}/api/video/progress/{download_id}",
            timeout=10
        )

        if progress_response.status_code == 200:
            progress_data = progress_response.json()
            status = progress_data.get('status')

            if status == 'completed':
                filename = progress_data.get('filename')
                print(f"\n[SUCCESS] Download completed!")
                print(f"Filename: {filename}")

                # Check actual file size on server
                import paramiko
                client = paramiko.SSHClient()
                client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
                client.connect('YOUR_SERVER_IP', username='ubuntu', password='YOUR_VPS_PASSWORD', timeout=10, allow_agent=False, look_for_keys=False)

                stdin, stdout, stderr = client.exec_command(f'ls -lh ~/savevideospk/downloads/{filename}')
                file_info = stdout.read().decode('utf-8', errors='ignore').strip()
                print(f"\nFile on server:")
                print(file_info)

                # Check encoding
                stdin, stdout, stderr = client.exec_command(f'ffprobe -v error -show_entries format=size -show_entries stream=codec_name,bit_rate -of default=noprint_wrappers=1:nokey=1 ~/savevideospk/downloads/{filename} 2>&1 | head -5')
                encoding_info = stdout.read().decode('utf-8', errors='ignore').strip()
                print(f"\nEncoding info:")
                print(encoding_info)

                client.close()
                break
            elif status == 'error':
                print(f"[ERROR] {progress_data.get('error')}")
                break

except Exception as e:
    print(f"[ERROR] {e}")
    import traceback
    traceback.print_exc()
