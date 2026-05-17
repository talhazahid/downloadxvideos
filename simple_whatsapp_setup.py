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
    print(">> Installing Chrome dependencies for Puppeteer...")
    client.connect(host, username=username, password=password, timeout=15, allow_agent=False, look_for_keys=False)

    # Install Chrome dependencies
    stdin, stdout, stderr = client.exec_command('''
        sudo apt-get update -qq &&
        sudo apt-get install -y -qq chromium-browser chromium-chromedriver 2>&1 | tail -5
    ''', get_pty=True)

    # Wait for command and show output
    import time
    time.sleep(2)

    # Read password prompt if any
    if stdout.channel.recv_ready():
        output = stdout.channel.recv(1024).decode('utf-8', errors='ignore')
        if 'password' in output.lower():
            stdin.write(password + '\n')
            stdin.flush()

    # Wait for installation
    print(">> Installing... (this may take 1-2 minutes)")
    stdout.channel.recv_exit_status()
    print(">> Chrome installed!")

    print("\n>> Updating .env file...")
    stdin, stdout, stderr = client.exec_command('''
        cd ~/savevideospk &&
        grep -q "WHATSAPP_PHONE" .env || echo "
# WhatsApp Config
DOMAIN=https://savevideoz.com
MONITOR_SERVER_URL=https://savevideoz.com
WHATSAPP_PHONE=+923213505587" >> .env
    ''')
    stdout.read()

    print(">> Restarting server (fixing corrupted file)...")
    # Get fresh server.js from git
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && git checkout server.js 2>&1')
    stdout.read()

    stdin, stdout, stderr = client.exec_command('pm2 restart server 2>&1')
    stdout.read()

    print("\n" + "="*60)
    print(">> Setup complete! Now testing WhatsApp...")
    print("="*60)
    print("\nRunning setup - you'll see QR code URL in a moment...")

    # Run WhatsApp setup
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && node setup-whatsapp.js 2>&1', get_pty=True)

    # Monitor output
    output_buffer = ""
    while True:
        if stdout.channel.recv_ready():
            chunk = stdout.channel.recv(1024).decode('utf-8', errors='ignore')
            output_buffer += chunk
            print(chunk, end='', flush=True)

            if "Test message sent" in output_buffer or "WhatsApp authentication successful" in output_buffer:
                print("\n\n>> SUCCESS!")
                break
        elif stdout.channel.exit_status_ready():
            break
        time.sleep(0.1)

except Exception as e:
    print(f"\n>> Error: {e}")
    import traceback
    traceback.print_exc()
finally:
    client.close()
