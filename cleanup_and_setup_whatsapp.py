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

    # Kill any Chrome/Chromium processes
    print(">> Killing existing browser processes...")
    stdin, stdout, stderr = client.exec_command('pkill -f chrome || pkill -f chromium || true')
    stdout.read()
    time.sleep(2)

    # Remove old auth directory
    print(">> Cleaning up old WhatsApp auth data...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && rm -rf .wwebjs_auth .wwebjs_cache 2>&1')
    stdout.read()

    print(">> Cleanup complete!")
    print("\n" + "="*60)
    print(">> NOW STARTING WHATSAPP SETUP")
    print("="*60)
    print("\n>> Open this URL in your browser:")
    print("   https://savevideoz.com/whatsapp-setup")
    print("\n>> Scan the QR code with your phone when it appears!")
    print("\n>> Running setup (will take up to 2 minutes)...")
    print("="*60 + "\n")

    # Run setup with PTY for real-time output
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && timeout 120 node setup-whatsapp.js 2>&1', get_pty=True)

    # Read output in real-time
    output_buffer = ""
    while True:
        if stdout.channel.recv_ready():
            chunk = stdout.channel.recv(1024).decode('utf-8', errors='ignore')
            output_buffer += chunk
            print(chunk, end='', flush=True)

            if "WhatsApp authentication successful" in output_buffer or "Test message sent" in output_buffer:
                print("\n\n" + "="*60)
                print(">> SUCCESS! WhatsApp is now connected!")
                print("="*60)
                print("\nYou should have received a test message on WhatsApp.")
                print("\nNext step: Set up daily cronjob")
                print("SSH to VPS and run:")
                print("  ssh ubuntu@YOUR_SERVER_IP")
                print("  cd ~/savevideospk")
                print("  chmod +x setup-cronjob.sh")
                print("  ./setup-cronjob.sh")
                break
        elif stdout.channel.exit_status_ready():
            # Read any remaining output
            remaining = stdout.channel.recv(4096).decode('utf-8', errors='ignore')
            if remaining:
                print(remaining, end='', flush=True)
            break

        time.sleep(0.1)

except KeyboardInterrupt:
    print("\n\n>> Interrupted by user")
    print(">> You can manually run: ssh ubuntu@YOUR_SERVER_IP")
    print("   cd ~/savevideospk && node setup-whatsapp.js")
except Exception as e:
    print(f"\n>> Error: {e}")
    import traceback
    traceback.print_exc()
finally:
    client.close()
