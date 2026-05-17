#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import paramiko
import time
import sys

# Fix Windows console encoding
if sys.platform == 'win32':
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'

print(">> Running WhatsApp Setup on VPS...")
print("="*60)

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

try:
    print("\n[1] Connecting to VPS...")
    client.connect(host, username=username, password=password, timeout=15, allow_agent=False, look_for_keys=False)
    print(">> Connected to", host)

    # Make sure latest code is there
    print("\n[2] Syncing latest files...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && git fetch origin && git reset --hard origin/main 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore').strip()
    print(output[:300] if output else ">> Code synced")

    # Start WhatsApp setup in background
    print("\n[3] Starting WhatsApp setup (running in background)...")
    print("\n>> The QR code will be available at:")
    print("   https://savevideoz.com/whatsapp-setup")
    print("\n>> Open that URL in your browser NOW and scan the QR code!")
    print("\n>> This script will run for 2 minutes to give you time to scan...")
    print("="*60)

    # Run setup-whatsapp.js in background with nohup
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && nohup node setup-whatsapp.js > /tmp/whatsapp-setup.log 2>&1 & echo $!')
    pid = stdout.read().decode('utf-8').strip()
    print(f"\n>> WhatsApp setup process started (PID: {pid})")

    # Wait and show logs
    time.sleep(5)

    print("\n>> Checking setup logs...")
    for i in range(12):  # Check for 1 minute
        stdin, stdout, stderr = client.exec_command('tail -20 /tmp/whatsapp-setup.log 2>/dev/null')
        logs = stdout.read().decode('utf-8', errors='ignore').strip()
        if logs:
            print(f"\n[Log Update {i+1}/12]")
            print(logs[-500:])  # Show last 500 chars

            if "WhatsApp client is ready" in logs or "WhatsApp authentication successful" in logs:
                print("\n" + "="*60)
                print(">> SUCCESS! WhatsApp is connected!")
                print("="*60)
                break
            elif "QR CODE READY" in logs or "savevideoz.com/whatsapp-setup" in logs:
                print("\n>> QR Code is ready! Go scan it now:")
                print("   https://savevideoz.com/whatsapp-setup")

        time.sleep(5)

    print("\n>> Setup script is running in background on VPS")
    print(">> You have a few minutes to scan the QR code")
    print(">> After scanning, you can proceed to set up the cronjob")

except Exception as e:
    print(f"\n>> Error: {e}")
    import traceback
    traceback.print_exc()

finally:
    client.close()
    print("\nConnection closed")
