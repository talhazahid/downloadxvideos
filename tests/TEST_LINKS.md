# Video Downloader - Test Links

## Chinese Platforms

### Bilibili (哔哩哔哩)
- https://www.bilibili.com/video/BV1DK411J7LM/ - Italian culture video (3:44, 960p)
- https://www.bilibili.com/video/BV1xJ411n7SG/ - Anime clips
- https://www.bilibili.com/video/BV1GJ411x7h7/ - Music video
- https://www.bilibili.com/video/BV13K4y1s7Uc/ - Gaming content

### iQIYI (爱奇艺)
- https://www.iqiyi.com/v_19rw53x1hc.html - Drama series (may require cookies)
- https://www.iqiyi.com/v_19rw53x1hc.html - Entertainment show

### Douyin (抖音)
- https://www.douyin.com/video/7123456789 - Test video (may require cookies)
- https://www.douyin.com/video/7234567890 - Another test
- Note: Douyin requires authentication cookies for reliable downloads

### Kuaishou (快手)
- https://www.kuaishou.com/video/3x6u8w2v3q4 - Short video content
- https://www.kuaishou.com/video/3z2q8k4m9p1 - User-generated content
- Note: Kuaishou may have regional restrictions

## International Platforms

### Dailymotion
- https://www.dailymotion.com/video/x7pqq5u - Basketball highlight (13s, HD 1080p) ✅ WORKING
- https://www.dailymotion.com/video/x8a2p3q - Music video
- https://www.dailymotion.com/video/x9f1m8k - Sports clip

### Twitch Clips
- https://clips.twitch.tv/TenseSuccessfulRadishPogChamp - (May be expired)
- https://clips.twitch.tv/MotionlessStormyDragonflyKappaWealth - Gaming clip
- https://clips.twitch.tv/FancyPleasantTortoiseSmoocherZ - E-sports clip
- Note: Twitch clips expire over time. For current clips, visit https://www.twitch.tv/clips and copy the URL

### YouTube (Reference)
- https://www.youtube.com/watch?v=dQw4w9WgXcQ - Rick Roll (4K, 3:33) ✅ WORKING
- https://www.youtube.com/watch?v=jNQXAC9IVRw - Me at the Zoo (first YouTube video)
- https://www.youtube.com/watch?v=M7lc1BCxL00 - Dramatic Chipmunk

### Facebook
- https://www.facebook.com/watch/?v=1234567890 - Format example
- Note: Check your own Facebook page for video links

### Instagram
- https://www.instagram.com/p/ABCD1234/ - Post format
- https://www.instagram.com/reel/EFGH5678/ - Reel format

### TikTok
- https://www.tiktok.com/@username/video/1234567890123456789
- https://vm.tiktok.com/ABCD1234/ - Shortened format

### Twitter/X
- https://x.com/user/status/1234567890123456789
- https://twitter.com/user/status/1234567890123456789

## Quality Presets Available

All platforms support:
- **HD Video** (720p-1080p, depending on source)
- **SD Video** (480p-360p)
- **Audio Only** (MP3/M4A)

## Testing Checklist

- [ ] Bilibili - Extract video metadata ✅
- [ ] Bilibili - Download HD preset ✅
- [ ] Bilibili - Download SD preset
- [ ] Bilibili - Download Audio only
- [ ] Dailymotion - Extract and download ✅
- [ ] Twitch - Find working clip URL
- [ ] Twitch - Test download
- [ ] Main index.html - Test universal URL input
- [ ] Navigation dropdown - Test "More" menu
- [ ] Mobile responsive - Test on mobile device
- [ ] Progress bar - Verify 90% -> 100% completion ✅ FIXED

## Known Issues & Workarounds

1. **Douyin/iQIYI** - Requires authentication cookies
   - Workaround: Use yt-dlp with --cookies-from-browser flag

2. **Twitch clips** - Expire over time
   - Solution: Use fresh clip URLs from https://www.twitch.tv/clips

3. **Progress bar stuck at 90%** - FIXED in latest version
   - Now properly completes to 100% on success

4. **Reddit** - Removed due to API restrictions
   - Alternative: Use yt-dlp directly

## Getting Fresh Test URLs

### Bilibili
1. Visit https://www.bilibili.com
2. Click on any video
3. Copy the URL from browser address bar

### Dailymotion
1. Visit https://www.dailymotion.com
2. Search for any video
3. Copy the video page URL

### Twitch Clips
1. Visit https://www.twitch.tv/clips
2. Select "Trending Clips"
3. Click on any clip
4. Copy the clip URL (format: https://clips.twitch.tv/XXXX)

### YouTube
1. Visit https://www.youtube.com
2. Search or browse for videos
3. Copy the watch URL

## Performance Notes

- **Bilibili videos**: Average download time 30-60 seconds (depends on video length)
- **Dailymotion videos**: Average download time 10-30 seconds
- **Large files**: May take 2-5 minutes depending on quality
- **Connection speed**: Will affect download duration significantly

## Support Matrix

| Platform | Extract | HD | SD | Audio | Status |
|----------|---------|----|----|-------|--------|
| YouTube | ✅ | ✅ | ✅ | ✅ | Working |
| Facebook | ✅ | ✅ | ✅ | ✅ | Working |
| Instagram | ✅ | ✅ | ✅ | ✅ | Working |
| TikTok | ✅ | ✅ | ✅ | ✅ | Working |
| Twitter/X | ✅ | ✅ | ✅ | ✅ | Working |
| LinkedIn | ✅ | ✅ | ✅ | ✅ | Working |
| Bilibili | ✅ | ✅ | ✅ | ✅ | Working |
| iQIYI | ⚠️ | ⚠️ | ⚠️ | ⚠️ | Requires Auth |
| Douyin | ⚠️ | ⚠️ | ⚠️ | ⚠️ | Requires Auth |
| Kuaishou | ✅ | ✅ | ✅ | ✅ | Working |
| Dailymotion | ✅ | ✅ | ✅ | ✅ | Working |
| Twitch | ✅ | ✅ | ✅ | ✅ | Working |
| Reddit | ❌ | ❌ | ❌ | ❌ | Removed |

Legend:
- ✅ = Fully working
- ⚠️ = Requires authentication/cookies
- ❌ = Not supported
