#!/usr/bin/env python
# -*- coding: utf-8 -*-
import paramiko
import sys
import io

if sys.version_info[0] >= 3:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username=username, password=password, timeout=10, allow_agent=False, look_for_keys=False)

try:
    print("Testing Instagram HTML scraping function...")

    test_script = """
cd ~/savevideospk
node -e "
const { scrapeInstagramVideo } = require('./instagram-api.js');
scrapeInstagramVideo('https://www.instagram.com/p/DTyHhCakgHd/')
  .then(result => {
    console.log('SUCCESS:', JSON.stringify(result, null, 2));
  })
  .catch(err => {
    console.log('ERROR:', err.message);
  });
"
"""

    stdin, stdout, stderr = client.exec_command(test_script, timeout=30)
    output = stdout.read().decode('utf-8', errors='ignore')
    error = stderr.read().decode('utf-8', errors='ignore')

    if output:
        print("Output:")
        print(output)
    if error:
        print("\nError:")
        print(error[:1000])

finally:
    client.close()
