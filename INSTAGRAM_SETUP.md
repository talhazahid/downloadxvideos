# Instagram API Setup Guide

## Overview
Your self-hosted Instagram API has been successfully deployed and replaces RapidAPI dependency. However, Instagram requires authentication cookies to access most content.

## What Changed
- **Before:** Used RapidAPI (instagram120.p.rapidapi.com) - Paid service with rate limits
- **Now:** Self-hosted Instagram scraper using yt-dlp - Free, unlimited, under your control

## Current Status
✅ Instagram API deployed at `/api/instagram/links`
✅ Server integration complete
✅ RapidAPI dependency removed
⚠️ Instagram cookies required for full functionality

## Why Cookies Are Needed
Instagram now requires authentication for most posts/reels. Without cookies, yt-dlp receives an empty response from Instagram.

## How to Setup Instagram Cookies

### Method 1: Browser Extension (Recommended)
1. Install **"Get cookies.txt LOCALLY"** extension for your browser:
   - Chrome: https://chrome.google.com/webstore/detail/get-cookiestxt-locally/cclelndahbckbenkjhflpdbgdldlbecc
   - Firefox: https://addons.mozilla.org/en-US/firefox/addon/cookies-txt/

2. Login to Instagram in your browser

3. Go to https://www.instagram.com

4. Click the extension icon and select "Export cookies for this site"

5. Save the file as `instagram_cookies.txt`

6. Upload to VPS:
   ```bash
   scp instagram_cookies.txt ubuntu@YOUR_SERVER_IP:~/savevideospk/
   ```

7. Add to `.env` on VPS:
   ```bash
   ssh ubuntu@YOUR_SERVER_IP
   cd ~/savevideospk
   echo "INSTAGRAM_COOKIES_FILE=instagram_cookies.txt" >> .env
   pm2 restart video-downloader
   ```

### Method 2: yt-dlp Browser Cookies (Alternative)
If you don't want to export cookies manually, yt-dlp can extract them directly from your browser:

1. SSH into VPS:
   ```bash
   ssh ubuntu@YOUR_SERVER_IP
   cd ~/savevideospk
   ```

2. Update `.env`:
   ```bash
   echo "INSTAGRAM_COOKIES_BROWSER=firefox" >> .env  # or chrome, chromium, etc.
   pm2 restart video-downloader
   ```

3. Update `instagram-api.js` to use `--cookies-from-browser`:
   ```javascript
   const cookiesArg = process.env.INSTAGRAM_COOKIES_BROWSER
       ? `--cookies-from-browser ${process.env.INSTAGRAM_COOKIES_BROWSER}`
       : cookiesFile ? `--cookies "${cookiesFile}"` : '';
   ```

## Testing the Setup

After configuring cookies, test the API:

```bash
# Test on VPS
ssh ubuntu@YOUR_SERVER_IP

curl -X POST http://localhost:3000/api/instagram/links \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://www.instagram.com/reel/DQVNu9ZjIry/"}'
```

You should get a JSON response with video URLs and metadata.

## API Endpoints

### POST /api/instagram/links
Extract Instagram video/image with metadata
```bash
curl -X POST http://localhost:3000/api/instagram/links \
  -H 'Content-Type: application/json' \
  -d '{"url":"INSTAGRAM_URL"}'
```

Response format (matches old RapidAPI):
```json
[{
  "urls": [{"url": "video.mp4", "quality": "original"}],
  "pictureUrl": "thumbnail.jpg",
  "meta": {
    "title": "Caption text",
    "username": "instagram_user",
    "shortcode": "ABC123",
    "likeCount": 1234,
    "viewCount": 5678,
    "duration": 30
  }
}]
```

### GET /api/instagram/health
Check API status
```bash
curl http://localhost:3000/api/instagram/health
```

## Cost Savings

**RapidAPI Pricing (instagram120):**
- Basic: $10/month (1,000 requests)
- Pro: $50/month (10,000 requests)
- Ultra: $200/month (100,000 requests)

**Self-Hosted:**
- Cost: $0/month
- Limits: None (only VPS resources)
- Control: Full

## Maintenance

### Update yt-dlp regularly:
```bash
ssh ubuntu@YOUR_SERVER_IP
pip install --upgrade yt-dlp
pm2 restart video-downloader
```

### Cookie Refresh:
Instagram cookies expire after ~90 days. When downloads start failing:
1. Re-export cookies from browser
2. Upload to VPS
3. Restart server

## Troubleshooting

### Error: "Instagram sent an empty media response"
- Cookies not configured or expired
- Follow setup steps above

### Error: "Login required"
- Cookies expired
- Re-export and upload fresh cookies

### Error: "Too many requests"
- Instagram rate limiting
- Wait a few minutes
- Consider using multiple Instagram accounts with different cookies

## Files Modified
- `server.js:1180` - Updated to use self-hosted API (line 1180)
- `server.js:150` - Mounted Instagram API router
- `instagram-api.js` - New self-hosted Instagram scraper

## Next Steps
1. ✅ Setup Instagram cookies (see above)
2. Test with various Instagram URLs
3. Monitor logs: `pm2 logs video-downloader`
4. Remove RAPIDAPI_KEY from `.env` (no longer needed)
