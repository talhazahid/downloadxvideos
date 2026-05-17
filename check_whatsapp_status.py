#!/usr/bin/env python3
import paramiko
import sys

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

    # Check if setup-whatsapp.js exists
    print(">> Checking files...")
    stdin, stdout, stderr = client.exec_command('ls -la ~/savevideospk/setup-whatsapp.js ~/savevideospk/whatsapp-service.js 2>&1')
    print(stdout.read().decode('utf-8', errors='ignore'))

    # Check server status
    print("\n>> Checking server status...")
    stdin, stdout, stderr = client.exec_command('pm2 list 2>&1')
    print(stdout.read().decode('utf-8', errors='ignore')[:400])

    # Try to start setup directly
    print("\n>> Starting WhatsApp setup...")
    print(">> The QR code should appear at: https://savevideoz.com/whatsapp-setup")
    print("\n>> Starting setup process (will run for 60 seconds)...")

    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && timeout 60 node setup-whatsapp.js 2>&1', get_pty=True)

    # Read output in real-time
    import select
    while True:
        if stdout.channel.recv_ready():
            output = stdout.channel.recv(1024).decode('utf-8', errors='ignore')
            print(output, end='', flush=True)

            if "WhatsApp client is ready" in output or "Test message sent" in output:
                print("\n\n>> SUCCESS! WhatsApp is connected!")
                break
        elif stdout.channel.exit_status_ready():
            break

except KeyboardInterrupt:
    print("\n\n>> Interrupted by user")
except Exception as e:
    print(f"\n>> Error: {e}")
finally:
    client.close()
