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

    # Check server status
    print(">> Checking PM2 status...")
    stdin, stdout, stderr = client.exec_command('pm2 list 2>&1')
    print(stdout.read().decode('utf-8', errors='ignore'))

    # Check PM2 logs
    print("\n>> PM2 error logs (last 50 lines)...")
    stdin, stdout, stderr = client.exec_command('pm2 logs server --lines 50 --nostream --err 2>&1')
    print(stdout.read().decode('utf-8', errors='ignore'))

    # Check if Chrome/Puppeteer dependencies are installed
    print("\n>> Checking Puppeteer dependencies...")
    stdin, stdout, stderr = client.exec_command('which chromium || which google-chrome || echo "Chrome not found"')
    print(stdout.read().decode('utf-8', errors='ignore'))

except Exception as e:
    print(f"\n>> Error: {e}")
finally:
    client.close()
