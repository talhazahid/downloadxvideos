#!/usr/bin/env python3
import paramiko
import sys
import time

if sys.platform == 'win32':
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

try:
    client.connect(host, username=username, password=password, timeout=15, allow_agent=False, look_for_keys=False)

    # Kill existing processes
    print(">> Stopping old processes...")
    stdin, stdout, stderr = client.exec_command('pkill -9 -f "node setup-whatsapp" && pkill -9 -f chrome && sleep 2')
    stdout.read()

    # Clean up
    print(">> Cleaning up...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && rm -rf .wwebjs_auth .wwebjs_cache whatsapp-qr.png')
    stdout.read()

    print("\n" + "="*60)
    print(">> FRESH WHATSAPP SETUP - GET READY TO SCAN!")
    print("="*60)
    print("\nQR CODE WILL BE AT:")
    print("   https://savevideoz.com/whatsapp-qr.png")
    print("\nHave WhatsApp ready on your phone!")
    print("="*60 + "\n")

    time.sleep(2)

    # Start fresh setup
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && timeout 120 node setup-whatsapp.js 2>&1', get_pty=True)

    output_buffer = ""
    qr_announced = False

    while True:
        if stdout.channel.recv_ready():
            chunk = stdout.channel.recv(1024).decode('utf-8', errors='ignore')
            output_buffer += chunk
            print(chunk, end='', flush=True)

            # Announce when first QR is ready
            if "QR CODE READY" in output_buffer and not qr_announced:
                print("\n\n" + "="*60)
                print(">> QR CODE READY! SCAN NOW!")
                print("="*60)
                print("\n>> OPEN IN BROWSER:")
                print("   https://savevideoz.com/whatsapp-qr.png")
                print("\n>> SCAN WITH WHATSAPP:")
                print("   Settings > Linked Devices > Link a Device")
                print("\n>> You have ~60 seconds before it expires!")
                print("="*60 + "\n")
                qr_announced = True

            # Check for success
            if "WhatsApp authenticated" in output_buffer:
                print("\n\n" + "="*60)
                print(">> AUTHENTICATED! Waiting for ready status...")
                print("="*60)

            if "WhatsApp client is ready" in output_buffer:
                print("\n\n" + "="*60)
                print(">> SUCCESS! WHATSAPP IS CONNECTED!")
                print("="*60)
                time.sleep(2)
                break

            # Check for test message
            if "Test message sent" in output_buffer:
                print("\n\n" + "="*60)
                print(">> SUCCESS! Test message sent!")
                print("="*60)
                break

        elif stdout.channel.exit_status_ready():
            break

        time.sleep(0.1)

    print("\n\nSetup process completed.")

except KeyboardInterrupt:
    print("\n\n>> Interrupted by user")
except Exception as e:
    print(f"\n>> Error: {e}")
    import traceback
    traceback.print_exc()
finally:
    client.close()
