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

webhook_url = 'https://discord.com/api/webhooks/1466336916638007308/4IK9INS2n4FT4vhnCVwKxQc_Mu8AN_r0d3_Fiwz3UrVFoYUdozzDf_xo4_XY19rNfcPW'

print(">> Deploying Discord monitoring to VPS...")
print("="*60)

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

try:
    client.connect(host, username=username, password=password, timeout=15, allow_agent=False, look_for_keys=False)
    print(">> Connected to VPS\n")

    # Upload files
    print("[1/6] Uploading files...")
    sftp = client.open_sftp()
    sftp.put('platform-health-monitor.js', '/home/ubuntu/savevideospk/platform-health-monitor.js')
    sftp.put('test-discord.js', '/home/ubuntu/savevideospk/test-discord.js')
    sftp.put('setup-cronjob.sh', '/home/ubuntu/savevideospk/setup-cronjob.sh')
    sftp.close()
    print(">> Files uploaded!\n")

    # Update .env with Discord webhook
    print("[2/6] Configuring Discord webhook...")
    stdin, stdout, stderr = client.exec_command(f'''
        cd ~/savevideospk &&
        grep -q "DISCORD_WEBHOOK" .env || echo "" >> .env &&
        sed -i '/DISCORD_WEBHOOK=/d' .env &&
        echo 'DISCORD_WEBHOOK={webhook_url}' >> .env &&
        echo 'MONITOR_SERVER_URL=https://savevideoz.com' >> .env
    ''')
    stdout.read()
    print(">> Discord webhook configured!\n")

    # Make scripts executable
    print("[3/6] Making scripts executable...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && chmod +x platform-health-monitor.js test-discord.js setup-cronjob.sh')
    stdout.read()
    print(">> Scripts ready!\n")

    # Test Discord notification
    print("[4/6] Testing Discord notification...")
    print(">> Check your Discord channel now!")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && node test-discord.js 2>&1')
    output = stdout.read().decode('utf-8', errors='ignore')
    print(output)

    if 'successfully' in output.lower():
        print("\n>> SUCCESS! You should see a test message in Discord!\n")
    else:
        print("\n>> Warning: Check if the message arrived in Discord\n")

    # Test the actual monitor
    print("[5/6] Running platform health check...")
    print(">> This will test all platforms and send alerts if any fail...")
    stdin, stdout, stderr = client.exec_command('cd ~/savevideospk && timeout 120 node platform-health-monitor.js 2>&1 | tail -30')
    output = stdout.read().decode('utf-8', errors='ignore')
    print(output[-1000:])

    # Set up cronjob
    print("\n[6/6] Setting up daily cronjob...")
    print(">> The monitor will run daily at 9 AM")

    cron_cmd = '''
    (crontab -l 2>/dev/null | grep -v "platform-health-monitor.js";
    echo "0 9 * * * cd /home/ubuntu/savevideospk && /usr/bin/node platform-health-monitor.js >> /home/ubuntu/savevideospk/logs/cron.log 2>&1") | crontab -
    '''

    stdin, stdout, stderr = client.exec_command(cron_cmd)
    stdout.read()

    print(">> Cronjob installed!\n")

    # Show cronjob
    stdin, stdout, stderr = client.exec_command('crontab -l | grep platform-health')
    cron_output = stdout.read().decode('utf-8', errors='ignore')
    if cron_output:
        print(">> Active cronjob:")
        print(cron_output)

    print("\n" + "="*60)
    print(">> DEPLOYMENT COMPLETE!")
    print("="*60)
    print("\nWhat's set up:")
    print("  - Discord webhook configured")
    print("  - Test message sent to Discord")
    print("  - Platform monitor tested")
    print("  - Daily cronjob at 9 AM")
    print("\nYou'll get Discord alerts when platforms fail!")
    print("="*60 + "\n")

except Exception as e:
    print(f"\n>> Error: {e}")
    import traceback
    traceback.print_exc()
finally:
    client.close()
