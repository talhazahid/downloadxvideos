#!/usr/bin/env python
# -*- coding: utf-8 -*-
import paramiko
import time
import sys

# Force stdout to use UTF-8
if sys.version_info[0] >= 3:
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'

# Use SCP to upload the file
transport = paramiko.Transport((host, 22))
transport.connect(username=username, password=password)
sftp = paramiko.SFTPClient.from_transport(transport)

try:
    print("[1] Uploading server.js to VPS...")
    sftp.put('D:\\Projects\\Personal Work\\Savevideospk\\server.js', '/home/ubuntu/savevideospk/server.js')
    print("[OK] File uploaded")

    sftp.close()

    # Now restart the server via SSH
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(host, username=username, password=password, timeout=10, allow_agent=False, look_for_keys=False)

    print("[2] Killing old server process...")
    stdin, stdout, stderr = client.exec_command('pkill -9 -f "node server.js"')
    time.sleep(2)

    print("[3] Starting new server...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && nohup node server.js > logs/app.log 2>&1 &')
    time.sleep(3)

    print("[4] Verifying server is running...")
    stdin, stdout, stderr = client.exec_command('pgrep -f "node server.js" | head -1')
    pid = stdout.read().decode('utf-8', errors='ignore').strip()

    if pid:
        print(f"[SUCCESS] Server is running (PID: {pid})")
    else:
        print("[ERROR] Server failed to start")
        # Show logs
        stdin, stdout, stderr = client.exec_command('tail -20 ~/savevideospk/logs/app.log 2>/dev/null')
        print("Recent logs:")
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
