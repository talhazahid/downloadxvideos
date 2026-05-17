import paramiko
host = 'YOUR_SERVER_IP'
username = 'ubuntu'
password = 'YOUR_VPS_PASSWORD'
client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username=username, password=password, timeout=10, allow_agent=False, look_for_keys=False)
for cmd in ['pwd', 'ls -a', 'whoami']:
    stdin, stdout, stderr = client.exec_command(cmd)
    print(f'--- {cmd} ---')
    print(stdout.read().decode().strip())
    err = stderr.read().decode().strip()
    if err:
        print('err:', err)
client.close()
