#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import paramiko
import os
import sys

# Fix Windows console encoding
if sys.platform == 'win32':
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'

files_to_upload = [
    'whatsapp-service.js',
    'platform-health-monitor.js',
    'setup-whatsapp.js',
    'test-whatsapp.js',
    'setup-cronjob.sh',
    'package.json'
]

print(">> Uploading WhatsApp files to VPS...")
print("="*60)

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

try:
    print("\n[1] Connecting to VPS...")
    client.connect(host, username=username, password=password, timeout=15, allow_agent=False, look_for_keys=False)
    print(">> Connected to", host)

    # Create SFTP client
    sftp = client.open_sftp()

    # Upload files
    print("\n[2] Uploading files...")
    for filename in files_to_upload:
        local_path = filename
        remote_path = f'/home/ubuntu/savevideospk/{filename}'

        if os.path.exists(local_path):
            print(f"   Uploading {filename}...")
            sftp.put(local_path, remote_path)
            print(f"   >> {filename} uploaded")
        else:
            print(f"   >> WARNING: {filename} not found locally")

    sftp.close()

    # Make scripts executable
    print("\n[3] Making scripts executable...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && chmod +x setup-cronjob.sh setup-whatsapp.js test-whatsapp.js platform-health-monitor.js')
    stdout.read()
    print(">> Scripts are now executable")

    # Install dependencies
    print("\n[4] Installing npm dependencies...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && npm install 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore')
    if 'added' in output or 'up to date' in output:
        print(">> Dependencies installed")
    else:
        print(output[:300])

    # Restart server
    print("\n[5] Restarting server...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && pm2 restart server 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore')
    print(">> Server restarted")

    print("\n" + "="*60)
    print(">> FILES UPLOADED SUCCESSFULLY!")
    print("="*60)

except Exception as e:
    print(f"\n>> Error: {e}")
    import traceback
    traceback.print_exc()

finally:
    client.close()
    print("\nConnection closed")
