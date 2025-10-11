# Fix SSH Access to VPS

## Problem
SSH keeps prompting for password even though credentials are known, and then authentication fails.

**Root Cause**: Your SSH public key is not in the VPS's `~/.ssh/authorized_keys` file.

## Solution Options

### Option 1: Add SSH Key via VPS Control Panel (Easiest)

1. **Access your VPS provider's control panel** (OVH, DigitalOcean, Linode, etc.)
2. **Go to the console/terminal** section
3. **Login using the web console** (doesn't require SSH)
4. **Add your public key**:
   ```bash
   mkdir -p ~/.ssh
   chmod 700 ~/.ssh
   echo "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINoFuQLpI3mwt4KPyn+zkidqPo+zGSQbzHD2tAOkS6lf auto@savevideos.pk" >> ~/.ssh/authorized_keys
   chmod 600 ~/.ssh/authorized_keys
   ```
5. **Test SSH** from your local machine:
   ```bash
   ssh ubuntu@YOUR_SERVER_IP "echo 'Success!'"
   ```

### Option 2: Use WinSCP with Password (If password works there)

Sometimes WinSCP handles password auth better than command-line SSH.

1. **Download WinSCP**: https://winscp.net/eng/download.php
2. **Install and open it**
3. **Connect**:
   - File protocol: SFTP
   - Host name: YOUR_SERVER_IP
   - Port: 22
   - User name: ubuntu
   - Password: YOUR_VPS_PASSWORD
4. **If WinSCP connects successfully**:
   - Upload `server.js` to `/tmp/`
   - Upload `download_video.py` to `/tmp/`
   - Then SSH to move them: Use WinSCP's built-in terminal (Ctrl+T)

### Option 3: Fix SSH Config File

Create/edit `C:\Users\talha\.ssh\config`:

```
Host savevideospk
    HostName YOUR_SERVER_IP
    User ubuntu
    IdentityFile C:\Users\talha\.ssh\id_ed25519
    PreferredAuthentications publickey,password
    PubkeyAuthentication yes
    PasswordAuthentication yes
```

Then try:
```bash
ssh savevideospk "echo 'Connected'"
```

### Option 4: Reset SSH Key on VPS (Nuclear option)

If you have VPS console access:

1. **Login to VPS via control panel console**
2. **Backup existing authorized_keys**:
   ```bash
   cp ~/.ssh/authorized_keys ~/.ssh/authorized_keys.backup
   ```
3. **Replace with your key**:
   ```bash
   echo "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINoFuQLpI3mwt4KPyn+zkidqPo+zGSQbzHD2tAOkS6lf auto@savevideos.pk" > ~/.ssh/authorized_keys
   chmod 600 ~/.ssh/authorized_keys
   ```
4. **Test from local**:
   ```bash
   ssh -i "C:\Users\talha\.ssh\id_ed25519" ubuntu@YOUR_SERVER_IP "echo 'Success'"
   ```

### Option 5: Generate New SSH Key Pair

If all else fails, create a new key and add it to VPS:

```bash
# Generate new key
ssh-keygen -t ed25519 -C "deploy@savevideos.pk" -f ~/.ssh/vps_key

# Display public key
cat ~/.ssh/vps_key.pub
```

Copy the output, then:
1. Login to VPS via control panel console
2. Add the key: `echo "PASTE_KEY_HERE" >> ~/.ssh/authorized_keys`
3. Test: `ssh -i ~/.ssh/vps_key ubuntu@YOUR_SERVER_IP`

## Temporary Workaround: Manual File Upload

Since SSH isn't working, here's how to deploy manually:

### Using VPS Control Panel Console

1. **Access VPS console** (OVH, DigitalOcean, etc.)
2. **Login as ubuntu**
3. **Create deployment directory**:
   ```bash
   mkdir -p ~/deploy
   cd ~/deploy
   ```
4. **Open text editor and paste server.js content**:
   ```bash
   nano server.js
   # Paste the entire server.js content
   # Press Ctrl+X, then Y, then Enter to save
   ```
5. **Move to web root**:
   ```bash
   sudo mv server.js /var/www/html/
   sudo chown www-data:www-data /var/www/html/server.js
   ```
6. **Restart Node**:
   ```bash
   pm2 restart all || sudo systemctl restart savevideospk
   ```

### Using Copy-Paste Method

If the VPS provider has a file upload feature in the control panel:
1. Upload `server.js` via web interface
2. SSH into web console
3. Move file: `sudo mv ~/uploaded/server.js /var/www/html/`
4. Restart: `pm2 restart all`

## Verification

Once SSH works, verify:

```bash
# Test connection
ssh ubuntu@YOUR_SERVER_IP "whoami"
# Output: ubuntu

# Check authorized keys
ssh ubuntu@YOUR_SERVER_IP "cat ~/.ssh/authorized_keys"
# Should show your public key

# Upload test
echo "test" > test.txt
scp test.txt ubuntu@YOUR_SERVER_IP:/tmp/
ssh ubuntu@YOUR_SERVER_IP "cat /tmp/test.txt"
# Output: test
```

## Why This Happened

The SSH key in `C:\Users\talha\.ssh\id_ed25519.pub` is not in the VPS's `~/.ssh/authorized_keys` file. This means:
- Key was never added to VPS
- Key was removed from VPS
- VPS was rebuilt/reinstalled
- Different VPS than the key was created for

## Quick Deploy Once SSH Works

```bash
cd "D:\Projects\Personal Work\Savevideospk"

# Upload critical files
scp server.js ubuntu@YOUR_SERVER_IP:/tmp/
scp download_video.py ubuntu@YOUR_SERVER_IP:/tmp/

# Deploy
ssh ubuntu@YOUR_SERVER_IP << 'EOF'
sudo mv /tmp/server.js /var/www/html/
sudo mv /tmp/download_video.py /var/www/html/
sudo chmod +x /var/www/html/download_video.py
sudo chown -R www-data:www-data /var/www/html/
pm2 restart all || sudo systemctl restart savevideospk
EOF

# Test
curl -X POST https://savevideos.pk/api/video/info -H "Content-Type: application/json" -d '{"url":"https://www.youtube.com/watch?v=dQw4w9WgXcQ"}'
```

## Next Steps

1. **Access VPS control panel** (OVH, Vultr, DigitalOcean, etc.)
2. **Use web console** to add your SSH key
3. **Test SSH connection** from local machine
4. **Run deployment** using scripts provided

The password `YOUR_VPS_PASSWORD` should work - the issue is SSH key authentication taking precedence and failing.
