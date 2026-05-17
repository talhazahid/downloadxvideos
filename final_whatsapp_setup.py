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

    # Upload updated whatsapp-service.js
    print(">> Uploading updated whatsapp-service.js...")
    sftp = client.open_sftp()
    sftp.put('whatsapp-service.js', '/home/ubuntu/savevideospk/whatsapp-service.js')
    sftp.close()
    print(">> File uploaded!")

    # Kill any existing setup processes
    print("\n>> Cleaning up old processes...")
    stdin, stdout, stderr = client.exec_command('pkill -f "node setup-whatsapp" || pkill -f chrome || true')
    stdout.read()
    time.sleep(2)

    # Remove old QR and auth files
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && rm -f whatsapp-qr.png && rm -rf .wwebjs_auth .wwebjs_cache')
    stdout.read()

    print("\n" + "="*60)
    print(">> STARTING WHATSAPP SETUP")
    print("="*60)
    print("\nThe QR code will be saved to:")
    print("   https://savevideoz.com/whatsapp-qr.png")
    print("\nOpen that URL to see and scan the QR code!")
    print("="*60 + "\n")

    # Run setup
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && timeout 120 node setup-whatsapp.js 2>&1', get_pty=True)

    output_buffer = ""
    start_time = time.time()

    while True:
        if stdout.channel.recv_ready():
            chunk = stdout.channel.recv(1024).decode('utf-8', errors='ignore')
            output_buffer += chunk
            print(chunk, end='', flush=True)

            # Check if QR is ready
            if "whatsapp-qr.png" in output_buffer and time.time() - start_time > 5:
                print("\n\n" + "="*60)
                print(">> QR CODE IS READY!")
                print("="*60)
                print("\nOPEN THIS URL NOW:")
                print("   https://savevideoz.com/whatsapp-qr.png")
                print("\nScan it with WhatsApp on your phone!")
                print("="*60 + "\n")

            if "Test message sent" in output_buffer or "WhatsApp authentication successful" in output_buffer:
                print("\n\n" + "="*60)
                print(">> SUCCESS! WhatsApp connected!")
                print("="*60)
                break

        elif stdout.channel.exit_status_ready():
            remaining = stdout.channel.recv(4096).decode('utf-8', errors='ignore')
            if remaining:
                print(remaining, end='', flush=True)
            break

        time.sleep(0.1)

except KeyboardInterrupt:
    print("\n\n>> Interrupted")
except Exception as e:
    print(f"\n>> Error: {e}")
    import traceback
    traceback.print_exc()
finally:
    client.close()
