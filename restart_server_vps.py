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

    # Upload updated server.js
    print(">> Uploading updated server.js...")
    sftp = client.open_sftp()
    sftp.put('server.js', '/home/ubuntu/savevideospk/server.js')
    sftp.close()
    print(">> server.js uploaded")

    # Kill all node processes
    print("\n>> Stopping server...")
    stdin, stdout, stderr = client.exec_command('pm2 delete all 2>&1 || pkill -9 node')
    stdout.read()
    time.sleep(2)

    # Start server fresh
    print("\n>> Starting server...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && pm2 start server.js --name server 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore')
    print(output[:400])

    time.sleep(3)

    # Check status
    print("\n>> Checking server status...")
    stdin, stdout, stderr = client.exec_command('pm2 list 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore')
    print(output[:400])

    print("\n" + "="*60)
    print(">> Server restarted with WhatsApp routes!")
    print("="*60)
    print("\nNow try accessing:")
    print("  https://savevideoz.com/whatsapp-setup")

except Exception as e:
    print(f"\n>> Error: {e}")
    import traceback
    traceback.print_exc()
finally:
    client.close()
