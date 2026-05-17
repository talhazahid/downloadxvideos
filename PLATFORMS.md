# Supported Platforms - SaveVideoz

## Overview
This document lists all platforms supported by SaveVideoz based on the navigation menu and actual implementation.

## Supported Platforms (8 total)

### 1. **Facebook**
- **URL Pattern:** facebook.com, fb.watch
- **Downloader:** `/facebook-downloader.html`
- **Status:** ✅ Fully Supported
- **API Detection:** `facebook`

### 2. **Instagram**
- **URL Pattern:** instagram.com
- **Downloader:** `/instagram-downloader.html`
- **Status:** ✅ Fully Supported
- **API Detection:** `instagram`
- **Note:** Includes support for Reels, Stories, and regular posts

### 3. **TikTok**
- **URL Pattern:** tiktok.com
- **Downloader:** `/tiktok-downloader.html`
- **Status:** ✅ Fully Supported
- **API Detection:** `tiktok`

### 4. **Twitter/X**
- **URL Pattern:** twitter.com, x.com
- **Downloader:** `/twitter-downloader.html`
- **Status:** ✅ Fully Supported
- **API Detection:** `twitter/x`

### 5. **LinkedIn**
- **URL Pattern:** linkedin.com
- **Downloader:** `/linkedin-downloader.html`
- **Status:** ✅ Fully Supported
- **API Detection:** `linkedin`

### 6. **Dailymotion**
- **URL Pattern:** dailymotion.com, dai.ly
- **Downloader:** `/dailymotion-downloader.html`
- **Status:** ✅ Fully Supported
- **API Detection:** `dailymotion`

### 7. **Twitch**
- **URL Pattern:** twitch.tv
- **Downloader:** `/twitch-downloader.html`
- **Status:** ✅ Fully Supported
- **API Detection:** `twitch`

### 8. **Bilibili**
- **URL Pattern:** bilibili.com
- **Downloader:** `/bilibili-downloader.html`
- **Status:** ✅ Fully Supported
- **API Detection:** `bilibili`
- **Note:** Chinese platform

## Platform Detection Logic

The `detectPlatform(url)` function in `server.js` (line ~417) determines the platform by checking the URL hostname:

```javascript
function detectPlatform(url) {
    const hostname = new URL(url).hostname.toLowerCase();
    if (hostname.includes('facebook.com') || hostname.includes('fb.watch')) return 'facebook';
    if (hostname.includes('instagram.com')) return 'instagram';
    if (hostname.includes('tiktok.com')) return 'tiktok';
    if (hostname.includes('twitter.com') || hostname.includes('x.com')) return 'twitter/x';
    if (hostname.includes('linkedin.com')) return 'linkedin';
    if (hostname.includes('dailymotion.com') || hostname.includes('dai.ly')) return 'dailymotion';
    if (hostname.includes('twitch.tv')) return 'twitch';
    if (hostname.includes('bilibili.com')) return 'bilibili';
    return 'Unknown';
}
```

## Stats Tracking

All downloads are tracked in Redis with the following keys:
- `stats:total_downloads` - Total number of downloads
- `stats:total_size_bytes` - Total bytes downloaded
- `stats:platform_downloads:{platform}` - Downloads per platform
- `stats:platform_size_bytes:{platform}` - Total size per platform

### Tracked Platforms (in stats.js)
The following platforms are tracked in the stats system:
1. facebook
2. instagram
3. tiktok
4. twitter/x
5. linkedin
6. dailymotion
7. twitch
8. bilibili

## Page Routing

| Platform | HTML File | Route | Status |
|----------|-----------|-------|--------|
| Facebook | facebook-downloader.html | /facebook-downloader.html | ✅ |
| Instagram | instagram-downloader.html | /instagram-downloader.html | ✅ |
| TikTok | tiktok-downloader.html | /tiktok-downloader.html | ✅ |
| Twitter | twitter-downloader.html | /twitter-downloader.html | ✅ |
| LinkedIn | linkedin-downloader.html | /linkedin-downloader.html | ✅ |
| Dailymotion | dailymotion-downloader.html | /dailymotion-downloader.html | ✅ |
| Twitch | twitch-downloader.html | /twitch-downloader.html | ✅ |
| Bilibili | bilibili-downloader.html | /bilibili-downloader.html | ✅ |

## Statistics Page

The stats page (`/stats`) displays real-time download statistics for all supported platforms:
- **URL:** https://savevideoz.com/stats
- **API Endpoint:** https://savevideoz.com/api/stats
- **Refresh Interval:** Every 30 minutes
- **Bot Protection:** ✅ Enabled (blocks automated access)
- **Data Persistence:** ✅ Redis-backed (survives server restarts)

### Displayed Metrics per Platform
- Downloads count
- Total size downloaded (MB/GB)

---

**Last Updated:** October 30, 2025
**Document Version:** 1.0
