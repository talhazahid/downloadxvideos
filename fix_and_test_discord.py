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

    # Upload fixed file
    print(">> Uploading fixed platform-health-monitor.js...")
    sftp = client.open_sftp()
    sftp.put('platform-health-monitor.js', '/home/ubuntu/savevideospk/platform-health-monitor.js')
    sftp.close()
    print(">> File uploaded!\n")

    # Test again
    print(">> Testing Discord alert...")
    print(">> This will send a Discord notification if platforms fail\n")

    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && timeout 120 node platform-health-monitor.js 2>&1 | tail -40', get_pty=True)

    # Read output in real-time
    while True:
        if stdout.channel.recv_ready():
            chunk = stdout.channel.recv(1024).decode('utf-8', errors='ignore')
            print(chunk, end='', flush=True)
        elif stdout.channel.exit_status_ready():
            break

    print("\n\n>> Check your Discord channel for the alert message!")

except Exception as e:
    print(f"\n>> Error: {e}")
finally:
    client.close()
