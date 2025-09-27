# Video Downloader - Testing Checklist

This document provides a comprehensive testing checklist for the Video Downloader project. Test across local development, staging, and production environments. Use different platforms (YouTube, Instagram, Facebook, TikTok, LinkedIn, Reddit, Twitter/X) and video types (short/long, public/private where applicable).

## Prerequisites
- [ ] Node.js >=16 installed
- [ ] Python 3.6+ installed
- [ ] yt-dlp installed and updated (`pip install --upgrade yt-dlp`)
- [ ] Project dependencies installed (`npm install`)
- [ ] Downloads directory writable
- [ ] Test videos prepared (one per platform, various qualities)

## 1. Local Development Testing (Node.js Backend)
### Setup
- [ ] Run `npm run dev` - server starts without errors
- [ ] Visit `http://localhost:3000` - frontend loads correctly
- [ ] API health check: `GET /api/health` returns OK with yt-dlp status
- [ ] Setup check: `GET /api/check-setup` confirms yt-dlp installed

### Video Info Extraction
- [ ] POST `/api/video/info` with YouTube URL - returns title, duration, formats
- [ ] Test Instagram URL - extracts basic info (safe mode if PHP fallback)
- [ ] Test Facebook/TikTok/LinkedIn/Reddit/Twitter URLs - platform detection works
- [ ] Invalid URL - returns 400 error
- [ ] Localhost/malformed URL - blocked with validation error
- [ ] Rate limiting: 51+ requests in 15min - returns 429

### Video Download
- [ ] POST `/api/video/download` with valid URL, no format - downloads best 720p
- [ ] Specify format_id - downloads specific quality
- [ ] Audio Only - extracts MP3 successfully
- [ ] File served via `/api/download/:id/:file` - downloads with correct headers
- [ ] File expires after 1 hour - auto-cleanup works
- [ ] Invalid format/quality - returns 400
- [ ] Download rate limit: 2nd download in 1min - 429 error
- [ ] Large file (>100MB) - handles without timeout
- [ ] Partial download cleanup on failure

### Security & Edge Cases
- [ ] XSS attempt in URL - sanitized properly
- [ ] Directory traversal in filename - blocked
- [ ] Non-media file download - rejected
- [ ] Concurrent downloads (3+) - no crashes
- [ ] Memory leak check: 10+ downloads - stable memory usage

## 2. PHP Backend Testing (Shared Hosting / Safe Mode)
### Setup (cPanel/Shared Hosting)
- [ ] Upload files to cPanel, set permissions (755 for dirs, 644 for files)
- [ ] Test `api/health.php` - detects yt-dlp (if available) or safe mode
- [ ] `api/check-setup` - shows limitations

### Safe Mode Functionality
- [ ] `/api/video-info-safe.php` - returns enhanced placeholder info with limitations note
- [ ] Platform-specific details (e.g., Instagram shows post ID extraction)
- [ ] `/api/download-safe.php` - returns detailed platform instructions (no download)
- [ ] Rate limiting in PHP - 51+ requests - 429
- [ ] Invalid URLs - proper validation errors

### Full PHP Mode (if exec enabled)
- [ ] `api/video-info.php` - full yt-dlp extraction
- [ ] `api/download.php` - downloads with security checks
- [ ] File serving `api/serve-file.php` - secure with ID validation

## 3. Frontend Testing (Vue.js)
### UI/UX
- [ ] Page loads - responsive design on mobile/desktop
- [ ] URL input - validates supported platforms, shows error for invalid
- [ ] Clear button - clears URL and resets state
- [ ] Fetch Video - loading spinner, shows video preview
- [ ] Format selection - highlights selected, defaults to first
- [ ] Download button - triggers download, shows progress

### Integration
- [ ] Calls Node.js `/api/video/info` first - full info if available
- [ ] Fallback to PHP safe mode - shows instructions if Node.js fails
- [ ] Error handling - displays user-friendly messages
- [ ] Download link - creates blob/attachment, handles large files

### Accessibility
- [ ] Clear button has aria-label/title
- [ ] Error messages readable by screen readers
- [ ] Keyboard navigation - tab through form, enter to fetch

## 4. Deployment Testing
### Docker
- [ ] `docker build -t video-downloader .` - builds without errors
- [ ] `docker run -p 3000:3000 video-downloader` - runs, accessible
- [ ] Docker Compose - `docker-compose up` - health checks pass

### VPS (Ubuntu)
- [ ] SSH, install Node/Python/yt-dlp
- [ ] `npm install --production`, `pm2 start server.js`
- [ ] Nginx reverse proxy - HTTPS, static files served
- [ ] Firewall - port 3000/80/443 open

### Shared Hosting (cPanel)
- [ ] Upload via File Manager/FTP
- [ ] PHP safe mode - instructions display correctly
- [ ] .htaccess - CORS headers work
- [ ] Limitations - no direct downloads, but info works

### Vercel/Railway
- [ ] Deploy via Git - serverless functions (adapt for PHP/Node)
- [ ] Environment vars - PORT set
- [ ] Cold starts - API responds within 5s

## 5. Performance & Load Testing
- [ ] 10 concurrent info requests - no crashes
- [ ] 5 concurrent downloads - handles without overlap issues
- [ ] Memory usage - <500MB after 10 downloads
- [ ] Response time - info <5s, download starts <10s
- [ ] Disk cleanup - files removed after 1hr, no space leaks

## 6. Cross-Platform Testing
- [ ] macOS - local dev works
- [ ] Linux (Ubuntu) - VPS/Docker
- [ ] Windows - WSL or native Node/Python
- [ ] Browsers: Chrome, Firefox, Safari, Edge - UI consistent

## 7. yt-dlp Compatibility
- [ ] Update script: `npm run update-yt-dlp` - updates without issues
- [ ] Test after update - all platforms still work
- [ ] FFMPEG integration - audio extraction succeeds
- [ ] Playlist handling - single video only (no-playlist flag)

## Post-Test Actions
- [ ] Log all issues found
- [ ] Verify fixes
- [ ] Update this checklist with results
- [ ] Run full regression after changes

**Last Updated:** 2025-09-27