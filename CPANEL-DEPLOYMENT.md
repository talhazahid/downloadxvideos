# cPanel Deployment Guide

Deploy your Video Downloader to any shared hosting provider that supports cPanel (like GoDaddy, Hostinger, Namecheap, etc.).

## Prerequisites

Your hosting provider must support:
- PHP 7.4+ with shell_exec() enabled
- Python 3.6+ (most hosts have this)
- pip (Python package installer)
- SSH access or ability to install Python packages

## Step-by-Step Deployment

### 1. Prepare Files for Upload

Create a ZIP file with these files:
```
video-downloader/
├── index.html
├── .htaccess
├── cleanup.php
└── api/
    ├── video-info.php
    ├── download.php
    ├── serve-file.php
    └── health.php
```

### 2. Upload via cPanel File Manager

1. **Login to cPanel**
2. **Open File Manager**
3. **Navigate to public_html** (or your domain's folder)
4. **Upload the ZIP file**
5. **Extract the ZIP file**
6. **Set proper permissions:**
   - All `.php` files: 644
   - `downloads/` directory: 755 (create if doesn't exist)
   - `.htaccess`: 644

### 3. Install yt-dlp (Critical Step)

**Option A: SSH Access (Preferred)**
```bash
# Connect via SSH
ssh username@yourserver.com

# Install yt-dlp
pip3 install --user yt-dlp

# Or if pip3 doesn't work:
python3 -m pip install --user yt-dlp

# Test installation
yt-dlp --version
```

**Option B: Contact Hosting Support**
If you don't have SSH access:
1. Contact your hosting provider's support
2. Ask them to install `yt-dlp` for Python 3
3. Request: `pip3 install yt-dlp` to be run on your account

**Option C: Shared Hosting Workaround**
Some hosts may not allow yt-dlp installation. In this case:
1. Use a VPS instead (DigitalOcean $6/month)
2. Or switch to a host that supports Python packages

### 4. Test the Installation

1. **Visit your website:** `https://yourdomain.com`
2. **Check API health:** `https://yourdomain.com/api/health.php`
3. **Test with a YouTube URL**

Expected response from health endpoint:
```json
{
    "status": "OK",
    "message": "Video Downloader API is running",
    "ytDlpInstalled": true,
    "downloadsWritable": true,
    "phpVersion": "7.4.x",
    "timestamp": "2024-01-01 12:00:00"
}
```

### 5. Setup Automatic Cleanup (Recommended)

**Set up cron job in cPanel:**
1. Go to **Cron Jobs** in cPanel
2. Add new cron job:
   - **Minute:** 0
   - **Hour:** * 
   - **Day:** *
   - **Month:** *
   - **Weekday:** *
   - **Command:** `/usr/bin/php /home/username/public_html/cleanup.php`

This runs cleanup every hour to remove old downloaded files.

## Common Issues & Solutions

### Issue 1: "yt-dlp is not installed"

**Solution:**
- Ensure yt-dlp is installed via SSH
- Check if your host supports Python packages
- Contact hosting support

### Issue 2: "Downloads directory is not writable"

**Solution:**
```bash
# Create directory and set permissions
mkdir downloads
chmod 755 downloads
```

### Issue 3: "shell_exec() is disabled"

**Solution:**
- Contact hosting provider to enable `shell_exec()`
- Or switch to a VPS/dedicated server
- Some shared hosts disable this for security

### Issue 4: Script timeout during download

**Solution:**
Add to `.htaccess`:
```apache
php_value max_execution_time 300
php_value max_input_time 300
```

### Issue 5: Large file download fails

**Solution:**
Increase PHP limits in `.htaccess`:
```apache
php_value memory_limit 512M
php_value upload_max_filesize 500M
php_value post_max_size 500M
```

## Recommended Hosting Providers

**Budget-Friendly (with Python support):**
- Hostinger (~$3/month)
- Namecheap (~$3/month) 
- A2 Hosting (~$4/month)

**Premium (guaranteed Python/yt-dlp support):**
- DigitalOcean VPS ($6/month)
- Vultr VPS ($6/month)
- Linode VPS ($5/month)

**Free Options (limited):**
- 000webhost (basic PHP, may not support yt-dlp)
- InfinityFree (PHP only, limited shell access)

## Security Considerations

1. **Rate Limiting:** Built into PHP scripts
2. **File Cleanup:** Automatic deletion after 1 hour
3. **Input Validation:** URLs are sanitized
4. **Access Control:** .htaccess protects sensitive files

## Performance Optimization

1. **Enable Gzip:** Already included in .htaccess
2. **Cache Headers:** Set for static assets
3. **CDN:** Consider Cloudflare for global performance
4. **Monitoring:** Set up uptime monitoring

## Troubleshooting Commands

**Check PHP configuration:**
```php
<?php phpinfo(); ?>
```

**Test yt-dlp from PHP:**
```php
<?php
echo shell_exec('yt-dlp --version 2>&1');
echo shell_exec('python3 -m yt_dlp --version 2>&1');
?>
```

**Check file permissions:**
```bash
ls -la downloads/
ls -la api/
```

## Support

If you encounter issues:
1. Check the health endpoint first
2. Review hosting provider documentation
3. Contact hosting support for Python/shell_exec issues
4. Consider upgrading to VPS if shared hosting limitations persist

## File Structure After Deployment

```
public_html/
├── index.html              # Main frontend
├── .htaccess              # Server configuration
├── cleanup.php            # Cleanup script for cron
├── downloads/             # Temporary downloads (auto-created)
└── api/
    ├── video-info.php     # Get video information
    ├── download.php       # Download video
    ├── serve-file.php     # Serve downloaded files
    └── health.php         # Health check endpoint
```

Your video downloader should now be live and accessible at your domain!