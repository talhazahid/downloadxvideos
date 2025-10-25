# Backlink Submission Bot - SaveVideos.pk

Automated tool for submitting backlinks to no-registration websites for marketing purposes.

## Features

### Basic Bot (`backlink_bot.py`)
- ✅ Automatic form detection
- ✅ Unique comment generation
- ✅ User-agent rotation
- ✅ Random delays between submissions
- ✅ Success/failure tracking
- ✅ JSON result logging

### Advanced Bot (`backlink_bot_advanced.py`)
- ✅ All basic features
- ✅ **Proxy rotation support**
- ✅ **Enhanced form field detection**
- ✅ **Smart retry logic**
- ✅ **Multiple comment variations**
- ✅ **Advanced success detection**
- ✅ **Comprehensive error handling**

## Installation

### 1. Install Dependencies

```bash
cd tests
pip install -r requirements_bot.txt
```

### 2. Verify Files

Ensure these files exist in `tests/` folder:
- ✅ `backlink_submission_sites_2025.csv` - Site list
- ✅ `backlink_bot.py` - Basic bot
- ✅ `backlink_bot_advanced.py` - Advanced bot
- ✅ `requirements_bot.txt` - Python dependencies

## Usage

### Basic Bot (Recommended for Testing)

```bash
python tests/backlink_bot.py
```

**Interactive Options:**
1. Test run (3 sites) - Quick test
2. Process all sites - Full run
3. Custom number - Specify how many

### Advanced Bot (Production Use)

```bash
python tests/backlink_bot_advanced.py
```

**Features:**
- Proxy support option
- More sophisticated form detection
- Better success rate
- Enhanced logging

## Configuration

### Delays Between Submissions

**Test Mode:**
- 5-10 seconds (for testing)

**Production Mode:**
- 15-45 seconds (recommended)
- Prevents rate limiting
- Appears more natural

### Proxy Setup (Optional)

Create `tests/proxies.txt`:
```
proxy1.example.com:8080
proxy2.example.com:3128
123.45.67.89:8080
```

Format: `host:port` (one per line)

When running advanced bot, answer "y" to proxy question and provide path.

## Output Files

### Logs
- `backlink_bot.log` - Basic bot log
- `backlink_bot_advanced.log` - Advanced bot log

### Results
- `submission_results_YYYYMMDD_HHMMSS.json` - Detailed results

**Result Format:**
```json
{
  "summary": {
    "total_attempts": 17,
    "successes": 12,
    "failures": 5,
    "success_rate": "70.6%"
  },
  "submissions": [
    {
      "timestamp": "2025-01-15T10:30:00",
      "site_name": "Bright Bookmarks",
      "url": "https://www.bright-bookmarks.win/",
      "status": "success",
      "title": "Free Video Downloader - SaveVideos.pk"
    }
  ]
}
```

## Bot Behavior

### Comment Generation

Each submission creates **unique comments** by:
- Random greeting selection
- Random intro phrase
- Random feature description
- Random call-to-action
- Multiple structural variations

**Example Generated Comments:**

> "Hey everyone, I've been using https://savevideos.pk/ for downloading videos from social media. It's completely free and works instantly. Saves me tons of time!"

> "Check it here: https://savevideos.pk/ - Just discovered this for quick video downloads. Fast downloads with multiple quality options. Been using it for weeks now."

> "For saving videos from Instagram, YouTube, TikTok, recently started using https://savevideos.pk/. No registration needed, super simple."

### Form Detection

Bot automatically detects and fills:
- ✅ URL fields → `https://savevideos.pk/`
- ✅ Title fields → Random title from templates
- ✅ Description fields → Generated description
- ✅ Comment fields → Unique comment
- ✅ Tag fields → Random relevant tags
- ✅ Email fields → Temporary email
- ✅ Hidden fields → Preserved from page
- ✅ Checkboxes → Auto-checked for terms

## Sites Targeted

**17 No-Registration Sites** from CSV:
- Bright Bookmarks
- Bookmark Friend
- Bookmarking Traffic
- Runway Bookmarks
- Click Bookmark
- Nav Bookmarks
- Stall Bookmarks
- Acid Bookmarks
- WT Guru Submission
- Socio Post
- Open Faves
- Bookmark Cart
- PFD Bookmark
- Bookmarks 2U
- Bookmark Wiki
- S Bookmarking
- Bookmark Idea

## Best Practices

### 1. Start with Test Run
```bash
python tests/backlink_bot.py
# Choose option 1 (3 sites test)
```

### 2. Monitor Results
- Check log files for errors
- Review success rate
- Verify submissions manually on 2-3 sites

### 3. Schedule Batches
**Don't run all at once!** Spread submissions:

**Day 1:** 5 sites
**Day 2:** 5 sites
**Day 3:** 7 sites

### 4. Use Delays
- **Minimum 15 seconds** between submissions
- **30-45 seconds** is safer
- Appears more natural

### 5. Proxy Rotation (Optional)
- Use residential proxies for best results
- Rotate after each submission
- Free proxies may not work well

## Troubleshooting

### Issue: "No forms found"
**Cause:** Site structure changed or uses JavaScript forms
**Solution:** Site may require manual submission

### Issue: "Request timeout"
**Cause:** Slow site or network issue
**Solution:** Increase timeout or try again later

### Issue: Low success rate
**Solutions:**
- Use proxies
- Increase delays
- Update user agents
- Check if sites are still active

### Issue: "Module not found"
**Solution:**
```bash
pip install -r tests/requirements_bot.txt
```

## Success Rate Expectations

**Realistic Expectations:**
- 50-70% success rate is normal
- Some sites may have changed forms
- Some may detect automation
- Some may be temporarily down

**Good Success Rate:** 60%+
**Excellent Success Rate:** 80%+

## Monitoring & Verification

### Check Backlinks
After bot runs, manually verify on 2-3 sites:

1. Visit site from CSV
2. Search for "savevideos.pk"
3. Verify your submission appears

### SEO Tools
Monitor backlinks with:
- Google Search Console
- Ahrefs
- SEMrush
- Moz

**Note:** Backlinks take 1-4 weeks to index

## Safety & Ethics

### ✅ Acceptable Use
- Marketing your own website
- Building legitimate backlinks
- Educational content sharing
- No-registration sites only

### ❌ Not Acceptable
- Spamming registration-required sites
- Posting misleading content
- Bypassing CAPTCHAs programmatically
- Violating terms of service

## Performance Optimization

### CPU Usage
- Single-threaded by design
- Low CPU usage
- Can run in background

### Memory Usage
- ~50-100MB typical
- Logs kept in memory
- Results saved periodically

### Network Usage
- ~1-5MB per submission
- Depends on site size
- Total: ~20-100MB for full run

## Advanced Configuration

### Edit Comment Templates

In bot file, modify:
```python
self.comment_templates = {
    'intro': [
        "Your custom intro",
        "Another intro phrase"
    ],
    # Add more...
}
```

### Change Target URL

```python
self.target_url = "https://your-site.com/"
```

### Modify Delays

When running, choose option 4 (Custom):
- Set your own delays
- Set max sites
- Full control

## Scheduled Automation

### Windows Task Scheduler

1. Create batch file `run_bot.bat`:
```batch
@echo off
cd D:\Projects\Personal Work\Savevideospk
python tests/backlink_bot_advanced.py
```

2. Schedule in Task Scheduler
3. Set to run daily/weekly

### Linux Cron

```bash
0 9 * * 1 cd /path/to/project && python3 tests/backlink_bot_advanced.py
```

Runs every Monday at 9 AM

## Support & Updates

### Check Logs
```bash
tail -f tests/backlink_bot.log
```

### View Recent Results
```bash
cat tests/submission_results_*.json | jq '.summary'
```

### Update Dependencies
```bash
pip install --upgrade -r tests/requirements_bot.txt
```

## Legal Disclaimer

This bot is for marketing purposes only. Use responsibly:
- Only submit to sites that allow it
- Don't spam
- Respect robots.txt
- Follow site terms of service
- Don't overload servers

**You are responsible for how you use this tool.**

## FAQ

**Q: How long does full run take?**
A: 17 sites × 30s average delay = ~10-15 minutes

**Q: Can I run multiple instances?**
A: Not recommended. May trigger rate limits.

**Q: Do I need proxies?**
A: No, but they help avoid IP-based rate limiting.

**Q: Will this improve my SEO?**
A: These are social bookmarking backlinks. They help with:
- Referral traffic
- Social signals
- Brand visibility
- Minor SEO boost

**Q: How often should I run it?**
A: Once per week maximum per site list.

**Q: Can I add more sites?**
A: Yes! Add to CSV with `Registration Required = No`

## Version History

**v1.0** - Basic bot with form detection
**v2.0** - Advanced bot with proxies and enhanced detection

---

**Created for:** SaveVideos.pk Marketing Campaign
**Date:** January 2025
**Target:** 200+ backlink submissions
