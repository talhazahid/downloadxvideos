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

    # Check for error logs
    print(">> Checking for WhatsApp errors...\n")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && ls -la .wwebjs_auth/ 2>&1')
    auth_info = stdout.read().decode('utf-8', errors='ignore')
    print("Auth directory:")
    print(auth_info[:500])

    # Check if there are any error files
    print("\n>> Checking recent errors...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && tail -100 /tmp/whatsapp-setup.log 2>/dev/null || echo "No log file"')
    logs = stdout.read().decode('utf-8', errors='ignore')
    if logs and "No log file" not in logs:
        print(logs[-1000:])

    print("\n>> Suggestions:")
    print("1. Check if you have too many linked devices in WhatsApp")
    print("2. Make sure WhatsApp is updated")
    print("3. Try using a different phone number: +923213505587")
    print("4. Check your internet connection")

except Exception as e:
    print(f"\n>> Error: {e}")
finally:
    client.close()
