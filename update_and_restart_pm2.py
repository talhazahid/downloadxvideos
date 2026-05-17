#!/usr/bin/env python
# -*- coding: utf-8 -*-
import paramiko
import time
import sys
import io

if sys.version_info[0] >= 3:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'

# Upload server.js
transport = paramiko.Transport((host, 22))
transport.connect(username=username, password=password)
sftp = paramiko.SFTPClient.from_transport(transport)

try:
    print("[1] Uploading server.js...")
    sftp.put('D:\\Projects\\Personal Work\\Savevideospk\\server.js', '/home/ubuntu/savevideospk/server.js')
    print("[OK] File uploaded")

    sftp.close()

    # Restart via PM2
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(host, username=username, password=password, timeout=10, allow_agent=False, look_for_keys=False)

    print("[2] Restarting server with pm2...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && pm2 restart server 2>&1')
    print(stdout.read().decode('utf-8', errors='ignore').strip()[:200])
    time.sleep(3)

    print("[3] Checking status...")
    stdin, stdout, stderr = client.exec_command('pm2 list | grep server')
    print(stdout.read().decode('utf-8', errors='ignore').strip())

    client.close()

except Exception as e:
    print(f"Error: {e}")
    import traceback
    traceback.print_exc()

finally:
    try:
        transport.close()
    except:
        pass
