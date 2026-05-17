const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { exec, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const util = require('util');
const winston = require('winston'); // Add for better logging
const axios = require('axios'); // For Discord webhooks
const { stats } = require('./stats');
const instagramApi = require('./instagram-api');
const tiktokApi = require('./tiktok-api');
const linkedinApi = require('./linkedin-api');
const facebookApi = require('./facebook-api');
const twitterApi = require('./twitter-api');
const bilibiliApi = require('./bilibili-api');
const dailymotionApi = require('./dailymotion-api');
const twitchApi = require('./twitch-api');
const whatsappService = require('./whatsapp-service');
const proxyManager = require('./proxy-manager');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const execAsync = util.promisify(exec);
const MAX_DOWNLOAD_SIZE_MB = Math.max(parseInt(process.env.MAX_DOWNLOAD_SIZE_MB || '300', 10) || 300, 1);
const MAX_DOWNLOAD_SIZE_BYTES = MAX_DOWNLOAD_SIZE_MB * 1024 * 1024;

// Trust proxy for rate limiting behind reverse proxy (nginx/apache)
app.set('trust proxy', 1);

function getInstagramCookiesFilePath() {
    const configured = (process.env.INSTAGRAM_COOKIES_FILE || process.env.IG_COOKIES_FILE || '').trim();
    if (!configured) return null;

    const resolved = path.isAbsolute(configured) ? configured : path.join(__dirname, configured);
    try {
        if (!fs.existsSync(resolved)) return null;
        return resolved;
    } catch {
        return null;
    }
}

function getFacebookCookiesFilePath() {
    const configured = (process.env.FACEBOOK_COOKIES_FILE || process.env.FB_COOKIES_FILE || '').trim();
    if (!configured) return null;

    const resolved = path.isAbsolute(configured) ? configured : path.join(__dirname, configured);
    try {
        if (!fs.existsSync(resolved)) return null;
        return resolved;
    } catch {
        return null;
    }
}

function getYtDlpAuthArgs(url) {
    let hostname = '';
    try {
        hostname = new URL(url).hostname.toLowerCase();
    } catch {
        return '';
    }

    if (hostname.includes('instagram.com')) {
        const cookiesPath = getInstagramCookiesFilePath();
        return cookiesPath ? `--cookies "${cookiesPath}"` : '';
    }

    if (hostname.includes('facebook.com') || hostname.includes('fb.watch')) {
        const cookiesPath = getFacebookCookiesFilePath();
        return cookiesPath ? `--cookies "${cookiesPath}"` : '';
    }

    return '';
}

// Setup logging
const logger = winston.createLogger({
    level: 'info',
    format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.errors({ stack: true }),
        winston.format.json()
    ),
    transports: [
        new winston.transports.File({ filename: 'error.log', level: 'error' }),
        new winston.transports.File({ filename: 'combined.log' }),
        new winston.transports.Console({
            format: winston.format.simple()
        })
    ]
});

// Create downloads directory if it doesn't exist
const downloadsDir = path.join(__dirname, 'downloads');
if (!fs.existsSync(downloadsDir)) {
    fs.mkdirSync(downloadsDir, { recursive: true });
}

// Store active download progress/state
// downloadId -> { progress: number(0-100), status: string, filename?: string, error?: string, process?: ChildProcess, clients: Set, createdAt: number }
const activeDownloads = new Map();

// Short-lived cache to avoid double yt-dlp calls (info + download)
// key -> { value, expiresAt }
const videoInfoCache = new Map();
const videoInfoInFlight = new Map();
const VIDEO_INFO_CACHE_TTL_MS = Math.max(
    30 * 1000,
    parseInt(process.env.VIDEO_INFO_CACHE_TTL_MS || String(30 * 60 * 1000), 10) || (30 * 60 * 1000)
);

// Instagram-specific throttling (per IP + global) to reduce rate limits
const IG_RATE_LIMIT_PER_IP_HOURLY = Math.max(
    5,
    parseInt(process.env.IG_RATE_LIMIT_PER_IP_HOURLY || '30', 10) || 30
);
const IG_RATE_LIMIT_GLOBAL_HOURLY = Math.max(
    50,
    parseInt(process.env.IG_RATE_LIMIT_GLOBAL_HOURLY || '300', 10) || 300
);
const IG_RATE_WINDOW_MS = 60 * 60 * 1000;
const igRateByIp = new Map(); // ip -> { count, resetAt }
let igGlobalRate = { count: 0, resetAt: Date.now() + IG_RATE_WINDOW_MS };

function checkInstagramRateLimit(ip) {
    const now = Date.now();
    if (!igGlobalRate.resetAt || igGlobalRate.resetAt < now) {
        igGlobalRate = { count: 0, resetAt: now + IG_RATE_WINDOW_MS };
    }
    if (igGlobalRate.count >= IG_RATE_LIMIT_GLOBAL_HOURLY) {
        return { allowed: false, retryAfterMs: igGlobalRate.resetAt - now };
    }

    const key = ip || 'unknown';
    const record = igRateByIp.get(key);
    if (!record || record.resetAt < now) {
        igRateByIp.set(key, { count: 1, resetAt: now + IG_RATE_WINDOW_MS });
        igGlobalRate.count += 1;
        return { allowed: true };
    }

    if (record.count >= IG_RATE_LIMIT_PER_IP_HOURLY) {
        return { allowed: false, retryAfterMs: record.resetAt - now };
    }

    record.count += 1;
    igGlobalRate.count += 1;
    return { allowed: true };
}

function getInstagramCookiesTargetPath() {
    const configured = (process.env.INSTAGRAM_COOKIES_FILE || process.env.IG_COOKIES_FILE || '').trim();
    if (configured) {
        return path.isAbsolute(configured) ? configured : path.join(__dirname, configured);
    }
    return path.join(__dirname, 'instagram_cookies.txt');
}

function getOrCreateDownload(downloadId) {
    if (!activeDownloads.has(downloadId)) {
        activeDownloads.set(downloadId, {
            progress: 0,
            status: 'initializing',
            filename: null,
            error: null,
            process: null,
            clients: new Set(),
            createdAt: Date.now()
        });
    }
    return activeDownloads.get(downloadId);
}

// Cleanup is now handled by cron job (see cleanup.js)

// Discord Webhook Notification Function
async function sendDiscordNotification({ url, platform, error }) {
    const webhookUrl = process.env.DISCORD_WEBHOOK;

    if (!webhookUrl) {
        logger.warn('Discord webhook not configured - skipping notification');
        return;
    }

    // Only send notifications for supported platforms (8 platforms)
    const supportedPlatforms = [
        'Instagram',
        'TikTok',
        'Facebook',
        'Twitter/X',
        'LinkedIn',
        'Bilibili',
        'Dailymotion',
        'Twitch'
    ];

    const platformMatch = supportedPlatforms.some(p =>
        platform && platform.toLowerCase().includes(p.toLowerCase())
    );

    if (!platformMatch) {
        logger.info(`Skipping Discord notification for unsupported platform: ${platform}`);
        return;
    }

    try {
        const embed = {
            title: '⚠️ Video Fetch Failed',
            color: 0xff6b6b, // Red
            fields: [
                {
                    name: '📱 Platform',
                    value: platform || 'Unknown',
                    inline: false
                },
                {
                    name: '🔗 URL',
                    value: url.length > 1024 ? url.substring(0, 1021) + '...' : url,
                    inline: false
                },
                {
                    name: '❌ Error',
                    value: error.length > 1024 ? error.substring(0, 1021) + '...' : error,
                    inline: false
                }
            ],
            timestamp: new Date().toISOString()
        };

        await axios.post(webhookUrl, {
            content: '@everyone Video fetch failed',
            allowed_mentions: { parse: ['everyone'] },
            embeds: [embed]
        }, {
            timeout: 5000 // 5 second timeout
        });

        logger.info('Discord notification sent for failed fetch');
    } catch (discordError) {
        logger.error('Failed to send Discord notification:', discordError.message);
    }
}

const VIDEO_EXTENSIONS_WITH_AUDIO = new Set(['.mp4', '.webm', '.mkv']);
const NO_AUDIO_ALERT_COOLDOWN_MS = Math.max(
    0,
    parseInt(process.env.NO_AUDIO_ALERT_COOLDOWN_SECONDS || '1800', 10) * 1000
);
const noAudioAlertCache = new Map();

function truncateDiscordField(value, maxLength = 1024) {
    const normalized = value === undefined || value === null ? 'N/A' : String(value);
    return normalized.length > maxLength
        ? `${normalized.substring(0, maxLength - 3)}...`
        : normalized;
}

function normalizeNoAudioAlertUrl(url) {
    if (!url) return 'unknown-url';
    try {
        const parsed = new URL(url);
        return `${parsed.origin}${parsed.pathname}`.toLowerCase();
    } catch {
        return String(url).trim().toLowerCase();
    }
}

function shouldSendNoAudioAlert({ url, platform }) {
    if (NO_AUDIO_ALERT_COOLDOWN_MS <= 0) return true;

    const now = Date.now();
    const cutoff = now - NO_AUDIO_ALERT_COOLDOWN_MS;

    for (const [key, lastSent] of noAudioAlertCache.entries()) {
        if (lastSent < cutoff) noAudioAlertCache.delete(key);
    }

    const key = `${String(platform || 'unknown').toLowerCase()}|${normalizeNoAudioAlertUrl(url)}`;
    const lastSent = noAudioAlertCache.get(key);
    if (lastSent && (now - lastSent) < NO_AUDIO_ALERT_COOLDOWN_MS) {
        return false;
    }

    noAudioAlertCache.set(key, now);
    return true;
}

async function fileHasAudioStream(filePath) {
    try {
        const escapedPath = String(filePath).replace(/'/g, `'\\''`);
        const { stdout } = await execAsync(
            `ffprobe -v error -select_streams a:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 '${escapedPath}'`,
            { timeout: 30000 }
        );
        return stdout.trim().length > 0;
    } catch (probeError) {
        logger.warn(`Audio stream probe failed for ${filePath}: ${probeError.message}`);
        return null;
    }
}

async function sendDiscordNoAudioAlert({ url, platform, filename, downloadId, filePath, requestedQuality, requestedFormatId }) {
    const webhookUrl = process.env.DISCORD_WEBHOOK;
    if (!webhookUrl) {
        logger.warn('Discord webhook not configured - skipping no-audio alert');
        return;
    }

    try {
        const embed = {
            title: 'Downloaded Video Missing Audio',
            color: 0xffa500,
            fields: [
                {
                    name: 'Platform',
                    value: truncateDiscordField(platform || 'Unknown'),
                    inline: true
                },
                {
                    name: 'Download ID',
                    value: truncateDiscordField(downloadId || 'Unknown'),
                    inline: true
                },
                {
                    name: 'Filename',
                    value: truncateDiscordField(filename || path.basename(filePath || 'Unknown')),
                    inline: false
                },
                {
                    name: 'Requested',
                    value: truncateDiscordField(`${requestedQuality || 'N/A'} / ${requestedFormatId || 'N/A'}`),
                    inline: false
                },
                {
                    name: 'URL',
                    value: truncateDiscordField(url || 'N/A'),
                    inline: false
                },
                {
                    name: 'Issue',
                    value: 'No audio stream found in final video file',
                    inline: false
                }
            ],
            timestamp: new Date().toISOString()
        };

        await axios.post(
            webhookUrl,
            {
                content: '@everyone No-audio video download detected',
                allowed_mentions: { parse: ['everyone'] },
                embeds: [embed]
            },
            { timeout: 5000 }
        );

        logger.warn(`Discord no-audio alert sent for download ${downloadId || filename || 'unknown'}`);
    } catch (discordError) {
        logger.error('Failed to send no-audio Discord alert:', discordError.message);
    }
}

async function checkAndAlertIfNoAudio({ url, platform, filename, downloadId, filePath, quality, formatId }) {
    if (!filePath || !fs.existsSync(filePath)) return;
    if (quality === 'Audio Only' || formatId === 'audio') return;

    const fileExt = path.extname(filename || filePath).toLowerCase();
    if (!VIDEO_EXTENSIONS_WITH_AUDIO.has(fileExt)) return;

    const hasAudio = await fileHasAudioStream(filePath);
    if (hasAudio === false) {
        if (!shouldSendNoAudioAlert({ url, platform })) {
            logger.warn(`No-audio alert suppressed by cooldown for ${platform || 'unknown'} ${url || ''}`);
            return;
        }

        await sendDiscordNoAudioAlert({
            url,
            platform,
            filename,
            downloadId,
            filePath,
            requestedQuality: quality,
            requestedFormatId: formatId
        });
    }
}

// Enhanced security middleware
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com'],
            scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https://unpkg.com', 'https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net'],
            imgSrc: ["'self'", 'data:', 'https:', 'http:'],
            connectSrc: ["'self'", 'https:'],
            frameSrc: ["'none'"],
        },
    },
    hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
    },
    noSniff: true,
    xssFilter: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

app.use(cors({
    origin: process.env.NODE_ENV === 'production' ? 'https://yourdomain.com' : true,
    credentials: true
}));

app.use(express.json({ limit: '10mb' })); // Reduced limit for security
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Enhanced rate limiting aligned with client-side (20 downloads per hour)
const apiLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour (matches client-side)
    max: 100, // Allow more API calls for info requests
    message: { error: 'Too many requests from this IP, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        logger.warn(`Rate limit exceeded for IP: ${req.ip}`);
        res.status(429).json({ error: 'Too many requests. Please try again after 1 hour.' });
    }
});

const downloadLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour (matches client-side)
    max: 20, // Match client-side limit of 20 downloads per hour
    message: { error: 'Downloads are rate limited to prevent abuse.' },
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        logger.warn(`Download limit exceeded for IP: ${req.ip}`);
        res.status(429).json({ error: 'Download limit reached (20 per hour). Please try again after 1 hour.' });
    }
});

app.use('/api', apiLimiter);
app.use('/api/video/download', downloadLimiter);

// Mount self-hosted APIs (replaces RapidAPI for all platforms)
app.use('/api/instagram', instagramApi);
app.use('/api/tiktok', tiktokApi);
app.use('/api/linkedin', linkedinApi);
app.use('/api/facebook', facebookApi);
app.use('/api/twitter', twitterApi);
app.use('/api/bilibili', bilibiliApi);
app.use('/api/dailymotion', dailymotionApi);
app.use('/api/twitch', twitchApi);

// Serve static files with no caching
app.use(express.static(__dirname, {
    maxAge: 0,
    etag: false,
    setHeaders: (res, path) => {
        if (path.endsWith('.html')) {
            res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.set('Pragma', 'no-cache');
            res.set('Expires', '0');
        } else {
            res.set('Cache-Control', 'no-cache');
        }
    }
}));

// Block access to sensitive files
app.use('/downloads', (req, res, next) => {
    res.status(403).json({ error: 'Direct access to downloads forbidden' });
});

// Enhanced yt-dlp check
async function checkYtDlp() {
    try {
        const { stdout } = await execAsync('yt-dlp --version');
        const version = stdout.trim();
        if (version && /^\d+\.\d+\.\d+/.test(version)) {
            logger.info(`yt-dlp version: ${version}`);
            return { installed: true, version };
        }
        return { installed: false, version: null };
    } catch (error) {
        logger.warn('yt-dlp check failed:', error.message);
        return { installed: false, version: null };
    }
}

// Enhanced URL validation
function validateUrl(url) {
    try {
        const parsed = new URL(url);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
            return { valid: false, error: 'URL must be HTTP or HTTPS' };
        }
        if (parsed.hostname.includes('localhost') || parsed.hostname === '127.0.0.1') {
            return { valid: false, error: 'Localhost URLs not allowed' };
        }
        if (url.length > 2000) {
            return { valid: false, error: 'URL too long' };
        }
        return { valid: true };
    } catch {
        return { valid: false, error: 'Invalid URL format' };
    }
}

// Helper function to extract Reddit video info using JSON API
async function getRedditVideoInfo(url) {
    const fetch = require('node-fetch');

    try {
        // Convert Reddit URL to JSON API endpoint - use old.reddit.com (more reliable)
        let jsonUrl = url.replace(/\?.*$/, '').trim();
        if (jsonUrl.includes('www.reddit.com')) {
            jsonUrl = jsonUrl.replace('www.reddit.com', 'old.reddit.com');
        } else if (!jsonUrl.includes('old.reddit.com')) {
            jsonUrl = jsonUrl.replace('reddit.com', 'old.reddit.com');
        }
        if (!jsonUrl.endsWith('.json')) {
            jsonUrl = jsonUrl.replace(/\/$/, '') + '.json';
        }

        logger.info(`Fetching Reddit JSON from: ${jsonUrl}`);

        const response = await fetch(jsonUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.5',
                'DNT': '1',
                'Connection': 'keep-alive',
                'Upgrade-Insecure-Requests': '1'
            },
            timeout: 30000
        });

        if (!response.ok) {
            throw new Error(`Reddit API returned ${response.status}`);
        }

        const data = await response.json();
        const post = data[0]?.data?.children[0]?.data;

        if (!post || !post.is_video) {
            throw new Error('Not a Reddit video post');
        }

        // Extract video and audio URLs
        const media = post.secure_media || post.media;
        const videoData = media?.reddit_video;

        if (!videoData) {
            throw new Error('No video data found');
        }

        // Reddit stores video and audio separately
        const videoUrl = videoData.fallback_url;
        const audioUrl = videoUrl.replace(/DASH_\d+\.mp4/, 'DASH_audio.mp4');

        // Create format options
        const formats = [];

        // Extract available qualities from the dash_url
        const qualities = [
            { height: 1080, label: 'HD Video' },
            { height: 720, label: 'HD Video' },
            { height: 480, label: 'SD Video' },
            { height: 360, label: 'SD Video' }
        ];

        qualities.forEach(q => {
            const qualityUrl = videoUrl.replace(/DASH_\d+\.mp4/, `DASH_${q.height}.mp4`);
            formats.push({
                quality: q.label,
                format: 'MP4',
                format_id: `reddit-${q.height}`,
                height: q.height,
                url: qualityUrl,
                has_audio: false
            });
        });

        // Add audio-only format
        formats.push({
            quality: 'Audio Only',
            format: 'M4A',
            format_id: 'reddit-audio',
            url: audioUrl
        });

        const result = {
            title: post.title || 'Reddit Video',
            duration: videoData.duration ? formatDuration(videoData.duration) : 'Unknown',
            thumbnail: post.thumbnail || post.preview?.images[0]?.source?.url || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23667eea" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3ENo Preview%3C/text%3E%3C/svg%3E',
            uploader: post.author || 'Unknown',
            view_count: post.ups || 0,
            formats: formats,
            platform: 'Reddit',
            id: post.id,
            upload_date: new Date(post.created_utc * 1000).toISOString().split('T')[0].replace(/-/g, ''),
            extracted_at: new Date().toISOString(),
            reddit_video_url: videoUrl,
            reddit_audio_url: audioUrl
        };

        logger.info(`Reddit video info extracted: ${result.title.substring(0, 50)}...`);
        return result;

    } catch (error) {
        logger.error(`Reddit extraction failed: ${error.message}`);
        throw new Error(`Failed to extract Reddit video: ${error.message}`);
    }
}

// Helper function to scrape YouTube video info directly from HTML
async function scrapeYouTubeVideo(url) {
    const fetch = require('node-fetch');

    try {
        logger.info(`Scraping YouTube video from: ${url}`);

        const response = await fetch(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
                'Accept-Encoding': 'gzip, deflate, br',
                'Cache-Control': 'max-age=0',
                'Sec-Ch-Ua': '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
                'Sec-Ch-Ua-Mobile': '?0',
                'Sec-Ch-Ua-Platform': '"Windows"',
                'Sec-Fetch-Dest': 'document',
                'Sec-Fetch-Mode': 'navigate',
                'Sec-Fetch-Site': 'none',
                'Sec-Fetch-User': '?1',
                'Upgrade-Insecure-Requests': '1',
                'DNT': '1',
                'Connection': 'keep-alive'
            },
            timeout: 30000,
            redirect: 'follow'
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const html = await response.text();

        // Extract video data from ytInitialPlayerResponse JavaScript object
        const playerResponseMatch = html.match(/var ytInitialPlayerResponse = ({.+?});/);
        if (!playerResponseMatch) {
            throw new Error('Could not find ytInitialPlayerResponse in page');
        }

        const playerResponse = JSON.parse(playerResponseMatch[1]);
        const videoDetails = playerResponse.videoDetails;
        const streamingData = playerResponse.streamingData;

        if (!streamingData || !videoDetails) {
            throw new Error('No streaming data found');
        }

        // Extract formats
        const formats = [];

        // Combined formats (video + audio)
        if (streamingData.formats) {
            streamingData.formats.forEach(format => {
                if (format.url) {
                    formats.push({
                        quality: format.qualityLabel || `${format.height}p` || 'Unknown',
                        format: 'MP4',
                        format_id: `yt_${format.itag}`,
                        height: format.height,
                        fps: format.fps || 30,
                        url: format.url
                    });
                }
            });
        }

        // Adaptive formats (video only or audio only)
        if (streamingData.adaptiveFormats) {
            streamingData.adaptiveFormats.forEach(format => {
                if (format.url && format.mimeType.includes('video')) {
                    formats.push({
                        quality: format.qualityLabel || `${format.height}p` || 'Unknown',
                        format: format.mimeType.includes('mp4') ? 'MP4' : 'WEBM',
                        format_id: `yt_adaptive_${format.itag}`,
                        height: format.height,
                        fps: format.fps || 30,
                        url: format.url
                    });
                }
            });
        }

        const thumbnails = videoDetails.thumbnail?.thumbnails || [];
        const bestThumbnail = thumbnails[thumbnails.length - 1]?.url || '';

        logger.info('Successfully scraped YouTube video from HTML');

        // Download thumbnail locally
        let finalThumbnail = null;
        if (bestThumbnail) {
            finalThumbnail = await downloadThumbnail(bestThumbnail, videoDetails.videoId);
            if (!finalThumbnail) {
                finalThumbnail = bestThumbnail;
            }
        }

        return {
            title: videoDetails.title || 'YouTube Video',
            duration: formatDuration(parseInt(videoDetails.lengthSeconds) || 0),
            thumbnail: finalThumbnail || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23667eea" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3ENo Preview%3C/text%3E%3C/svg%3E',
            uploader: videoDetails.author || 'Unknown',
            view_count: parseInt(videoDetails.viewCount) || 0,
            formats: formats.slice(0, 15).map(f => ({
                quality: f.quality,
                format: f.format,
                format_id: f.format_id,
                height: f.height
            })),
            platform: 'YouTube',
            id: videoDetails.videoId,
            extracted_at: new Date().toISOString(),
            extraction_method: 'html_scraping'
        };

    } catch (error) {
        logger.error(`YouTube HTML scraping failed: ${error.message}`);
        throw error;
    }
}

// Helper function to scrape Facebook video info directly from HTML
async function scrapeFacebookVideo(url) {
    const fetch = require('node-fetch');

    try {
        logger.info(`Scraping Facebook video from: ${url}`);

        // Try method 1: yt-dlp (preferred). If a cookies file is configured, it will be used.
        try {
            const authArgs = getYtDlpAuthArgs(url);
            logger.info(`Trying yt-dlp for Facebook${authArgs ? ' (with cookies)' : ''}...`);
            const { stdout } = await execAsync(`yt-dlp --force-ipv4 --impersonate chrome ${authArgs} --dump-json --no-playlist "${url}"`, { timeout: 60000 });

            const lines = stdout.trim().split('\n');
            const jsonLine = lines.find(line => line.trim().startsWith('{'));

            if (jsonLine) {
                const info = JSON.parse(jsonLine);

                logger.info('Successfully extracted Facebook video via yt-dlp');

                // Download thumbnail locally
                let finalThumbnail = null;
                if (info.thumbnail) {
                    finalThumbnail = await downloadThumbnail(info.thumbnail, info.id);
                    if (!finalThumbnail) {
                        finalThumbnail = info.thumbnail;
                    }
                }

                return {
                    title: info.title || 'Facebook Video',
                    duration: info.duration ? formatDuration(info.duration) : 'Unknown',
                    thumbnail: finalThumbnail,
                    uploader: info.uploader || 'Facebook User',
                    view_count: info.view_count || 0,
                    formats: extractFormats(info.formats || []),
                    platform: 'Facebook',
                    id: info.id || url.split('/').pop(),
                    extracted_at: new Date().toISOString(),
                    extraction_method: 'yt-dlp'
                };
            }
        } catch (ytdlpError) {
            logger.warn(`yt-dlp method failed: ${ytdlpError.message}`);
        }

        // Try method 2: HTML scraping for direct URLs (works for some public Facebook video pages).
        logger.info('Trying Facebook HTML scraping...');

        const response = await fetch(url, {
            headers: {
                // Surprisingly, a generic UA gets a more consistent response than a full Chrome UA for some share/reel URLs.
                'User-Agent': 'Mozilla/5.0',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
                'DNT': '1'
            },
            timeout: 30000,
            redirect: 'follow'
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const html = await response.text();
        const htmlLower = html.toLowerCase();

        // Common Facebook interstitials: login wall or generic error pages.
        if (htmlLower.includes('m.facebook.com\\/login') || htmlLower.includes('m.facebook.com/login') || htmlLower.includes('/login/?next=')) {
            throw new Error('Facebook login required: this video is behind a login wall (common for Reels/share links).');
        }
        if (htmlLower.includes('sorry, something went wrong') || htmlLower.includes('<title>error</title>')) {
            throw new Error('Facebook blocked automated access (error page).');
        }

        // Extract video URLs from HTML
        // Facebook embeds video URLs in various formats in the page source
        const videoUrlPatterns = [
            /"playable_url":"([^"]+)"/g,
            /"browser_native_hd_url":"([^"]+)"/g,
            /"browser_native_sd_url":"([^"]+)"/g,
            /"playable_url_quality_hd":"([^"]+)"/g,
            /sd_src:"([^"]+)"/g,
            /hd_src:"([^"]+)"/g,
            /"videoUrl":"([^"]+)"/g
        ];

        const videoUrls = [];

        for (const pattern of videoUrlPatterns) {
            let match;
            while ((match = pattern.exec(html)) !== null) {
                if (match[1]) {
                    // Decode Unicode escape sequences
                    const decodedUrl = match[1].replace(/\\u0025/g, '%').replace(/\\u002F/g, '/').replace(/\\\//g, '/').replace(/\\/g, '');
                    if (decodedUrl.startsWith('http') && !videoUrls.includes(decodedUrl)) {
                        videoUrls.push(decodedUrl);
                    }
                }
            }
        }

        if (videoUrls.length === 0) {
            let looksLikeReel = false;
            try {
                looksLikeReel = new URL(url).pathname.toLowerCase().includes('/reel/');
            } catch {}

            if (looksLikeReel) {
                throw new Error('Facebook Reel detected but no direct video URL was found. Reels are often protected and may require cookies/authentication.');
            }

            throw new Error('No video URLs found in Facebook page HTML');
        }

        logger.info(`Found ${videoUrls.length} video URLs via HTML scraping`);

        // Extract video metadata
        let title = 'Facebook Video';
        let thumbnail = null;

        // Extract title from meta tags
        const titleMatch = html.match(/<meta property="og:title" content="([^"]+)"/);
        if (titleMatch) {
            title = titleMatch[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#039;/g, "'");
        }

        // Extract thumbnail
        const thumbnailMatch = html.match(/<meta property="og:image" content="([^"]+)"/);
        if (thumbnailMatch) {
            thumbnail = thumbnailMatch[1];
        }

        // Download thumbnail locally
        let finalThumbnail = null;
        const videoId = url.split('/').pop();
        if (thumbnail) {
            finalThumbnail = await downloadThumbnail(thumbnail, videoId);
            if (!finalThumbnail) {
                finalThumbnail = thumbnail;
            }
        }

        // Return video info in expected format
        return {
            title: title,
            duration: 'Unknown',
            thumbnail: finalThumbnail,
            uploader: 'Facebook User',
            view_count: 0,
            formats: videoUrls.map((url, index) => ({
                quality: index === 0 ? 'HD Video' : 'SD Video',
                format: 'MP4',
                format_id: `fb-scraped-${index}`,
                direct_url: url,
                has_direct_url: true
            })),
            platform: 'Facebook',
            id: url.split('/').pop() || 'unknown',
            extracted_at: new Date().toISOString(),
            extraction_method: 'html_scraping'
        };

    } catch (error) {
        logger.error(`Facebook scraping failed: ${error.message}`);
        // Start error messages with "Facebook" so getVideoInfo can preserve the message as user-friendly.
        throw new Error(`Facebook extraction failed: ${error.message}`);
    }
}

// HTML scraping for Bilibili videos (fastest method)
async function scrapeBilibiliVideo(url) {
    const fetch = require('node-fetch');
    // Keep a resolved URL around so fallbacks don't keep hitting b23.tv short links.
    let resolvedUrl = url;

    try {
        logger.info(`Scraping Bilibili video from: ${url}`);

        // Prefer Bilibili public APIs (more reliable on VPS than yt-dlp for Bilibili).
        const headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            'Accept': 'application/json',
            'Referer': 'https://www.bilibili.com/'
        };

        // Resolve b23.tv short URLs
        if (url.includes('b23.tv/')) {
            try {
                const head = await fetch(url, { method: 'HEAD', headers, timeout: 10000, redirect: 'follow' });
                resolvedUrl = head.url || url;
            } catch (e) {
                const get = await fetch(url, { method: 'GET', headers, timeout: 15000, redirect: 'follow' });
                resolvedUrl = get.url || url;
            }
        }

        const parsed = new URL(resolvedUrl);
        const bvid = parsed.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/)?.[1] || parsed.searchParams.get('bvid');
        const page = Math.max(parseInt(parsed.searchParams.get('p') || '1', 10) || 1, 1);
        if (!bvid) throw new Error('Invalid Bilibili URL (missing BV id)');

        const viewResp = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`, { headers, timeout: 15000 });
        if (!viewResp.ok) throw new Error(`Bilibili: View API HTTP ${viewResp.status}`);
        const viewJson = await viewResp.json();
        if (viewJson.code !== 0 || !viewJson.data) {
            const code = Number(viewJson?.code);
            const message = typeof viewJson?.message === 'string' ? viewJson.message : 'Bilibili view API error';

            if (code === 62002 || message.includes('稿件不可见')) {
                throw new Error('Bilibili: This video is not visible (deleted/private).');
            }
            if (code === -412 || message.includes('请求被拦截')) {
                throw new Error('Bilibili: Request blocked by Bilibili (risk control). Please try again later.');
            }
            if (code === -403 || message.includes('访问权限不足')) {
                throw new Error('Bilibili: This video is not available (access denied or region restricted).');
            }

            throw new Error(`Bilibili: View API error (code ${isFinite(code) ? code : viewJson?.code}): ${message}`);
        }

        const data = viewJson.data;
        const title = data.title || 'Bilibili Video';
        const durationSeconds = Number(data.duration) || 0;
        const cid = (data.pages && data.pages[page - 1] && data.pages[page - 1].cid) || data.cid;
        if (!cid) throw new Error('Bilibili view API missing cid');

        let thumbnail = data.pic;
        if (thumbnail && thumbnail.startsWith('http://')) thumbnail = thumbnail.replace('http://', 'https://');
        let finalThumbnail = null;
        if (thumbnail) {
            finalThumbnail = await downloadThumbnail(thumbnail, bvid);
            if (!finalThumbnail) finalThumbnail = thumbnail;
        }

        // Get direct MP4 URL(s) for fast downloads
        const playResp = await fetch(
            `https://api.bilibili.com/x/player/playurl?bvid=${bvid}&cid=${cid}&qn=64&fnval=0&fourk=0`,
            { headers, timeout: 15000 }
        );
        if (!playResp.ok) throw new Error(`Bilibili: Playurl API HTTP ${playResp.status}`);
        const playJson = await playResp.json();
        if (!playJson || playJson.code !== 0 || !playJson.data) {
            const code = Number(playJson?.code);
            const message = typeof playJson?.message === 'string' ? playJson.message : 'Bilibili playurl API error';
            throw new Error(`Bilibili: Playurl API error (code ${isFinite(code) ? code : playJson?.code}): ${message}`);
        }
        const durl = playJson?.data?.durl?.[0];
        const sizeBytes = durl?.size;
        const backups = Array.isArray(durl?.backup_url) ? durl.backup_url : [];
        const directUrl = durl?.url || backups[0];

        const formats = [];
        if (directUrl) {
            formats.push({
                quality: 'HD Video',
                format: 'MP4',
                format_id: 'bilibili-720p',
                direct_url: directUrl,
                backup_urls: backups,
                has_direct_url: true,
                size: sizeBytes ? formatFileSize(sizeBytes) : ''
            });
        } else {
            throw new Error('Bilibili: Could not obtain a direct video URL for this video.');
        }

        logger.info('Successfully extracted Bilibili video via Bilibili APIs');
        return {
            title,
            duration: durationSeconds ? formatDuration(durationSeconds) : 'Unknown',
            thumbnail: finalThumbnail || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23667eea" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3ENo Preview%3C/text%3E%3C/svg%3E',
            uploader: data.owner?.name || 'Bilibili User',
            view_count: data.stat?.view || 0,
            formats: formats,
            platform: 'Bilibili',
            id: bvid,
            extracted_at: new Date().toISOString(),
            extraction_method: 'bilibili_api'
        };

    } catch (error) {
        const originalMessage = typeof error?.message === 'string' ? error.message : String(error);

        // If the API returned a definitive user-facing reason (e.g., "not visible"),
        // don't waste time trying yt-dlp; it will usually fail with transport errors.
        if (originalMessage.startsWith('Bilibili:') && (
            originalMessage.toLowerCase().includes('not visible') ||
            originalMessage.toLowerCase().includes('deleted') ||
            originalMessage.toLowerCase().includes('private')
        )) {
            logger.warn(`Bilibili API extraction failed: ${originalMessage}`);
            throw error;
        }

        logger.warn(`Bilibili API extraction failed, trying yt-dlp fallback: ${originalMessage}`);
        try {
            const ytdlpUrl = resolvedUrl || url;
            const { stdout } = await execAsync(`yt-dlp --force-ipv4 --impersonate chrome --dump-json --no-playlist "${ytdlpUrl}"`, { timeout: 60000 });
            const lines = stdout.trim().split('\n');
            const jsonLine = lines.find(line => line.trim().startsWith('{'));
            if (!jsonLine) throw new Error('Could not extract video via yt-dlp');

            const info = JSON.parse(jsonLine);
            logger.info('Successfully extracted Bilibili video via yt-dlp');

            // Convert HTTP thumbnail to HTTPS to avoid mixed content warnings
            let thumbnail = info.thumbnail;
            if (thumbnail && thumbnail.startsWith('http://')) {
                thumbnail = thumbnail.replace('http://', 'https://');
                logger.info(`Converted HTTP thumbnail to HTTPS: ${thumbnail}`);
            }

            // Download thumbnail locally for better loading
            let finalThumbnail = null;
            if (thumbnail) {
                finalThumbnail = await downloadThumbnail(thumbnail, info.id);
                if (!finalThumbnail) finalThumbnail = thumbnail;
            }

            return {
                title: info.title || 'Bilibili Video',
                duration: info.duration ? formatDuration(info.duration) : 'Unknown',
                thumbnail: finalThumbnail || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23667eea" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3ENo Preview%3C/text%3E%3C/svg%3E',
                uploader: info.uploader || 'Bilibili User',
                view_count: info.view_count || 0,
                formats: extractFormats(info.formats || []),
                platform: 'Bilibili',
                id: info.id || url.split('/').pop(),
                extracted_at: new Date().toISOString(),
                extraction_method: 'yt-dlp'
            };
        } catch (fallbackError) {
            const fallbackMessage = typeof fallbackError?.message === 'string' ? fallbackError.message : String(fallbackError);
            const fallbackLower = fallbackMessage.toLowerCase();
            logger.error(`Bilibili extraction failed: ${fallbackMessage}`);

            // If yt-dlp got blocked by risk control, surface that clearly.
            if (fallbackLower.includes('http error 412') || fallbackLower.includes('precondition failed')) {
                throw new Error('Bilibili: Request blocked by Bilibili (HTTP 412). Please try another video or try again later.');
            }

            // Prefer the original API error if it has a meaningful reason.
            if (originalMessage.startsWith('Bilibili:') || originalMessage.includes('稿件不可见')) {
                throw new Error(originalMessage.startsWith('Bilibili:') ? originalMessage : `Bilibili: ${originalMessage}`);
            }

            throw new Error(`Bilibili: Cannot extract video. ${fallbackMessage}`);
        }
    }
}

// HTML scraping for Dailymotion videos (fastest method)
async function scrapeDailymotionVideo(url) {
    const fetch = require('node-fetch');

    try {
        // Handle dai.ly short URLs - convert to full URL
        let fetchUrl = url;
        if (url.includes('dai.ly/')) {
            logger.info('Detected dai.ly short URL, resolving to full Dailymotion URL...');
            try {
                const headResponse = await fetch(url, {
                    method: 'HEAD',
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                    },
                    timeout: 10000,
                    redirect: 'follow'
                });
                fetchUrl = headResponse.url || url;
                logger.info(`Resolved short URL to: ${fetchUrl}`);
            } catch (e) {
                logger.warn(`Could not resolve short URL via HEAD request, will try GET: ${e.message}`);
            }
        }

        logger.info(`Scraping Dailymotion video from: ${fetchUrl}`);

        // HTML scraping FIRST (fastest method)
        logger.info('Trying HTML scraping for Dailymotion...');

        try {
            const response = await fetch(fetchUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                    'Cache-Control': 'max-age=0'
                },
                timeout: 30000,
                redirect: 'follow'
            });

            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const html = await response.text();
            const videoPatterns = [
                /"mp4src":"([^"]+)"/,
                /"playURL":"([^"]+)"/,
                /src="([^"]*dailymotion[^"]*\.mp4[^"]*)"/,
                /"contentUrl":"([^"]+)"/
            ];

            for (const pattern of videoPatterns) {
                const match = html.match(pattern);
                if (match && match[1]) {
                    logger.info('Found Dailymotion video URL in HTML');

                    // Try to extract thumbnail from HTML
                    let thumbnailUrl = null;
                    const thumbnailPatterns = [
                        /"src":"([^"]*\.(jpg|png)[^"]*)"/,
                        /img[^>]*poster="([^"]+)"/,
                        /og:image[^>]*content="([^"]+)"/
                    ];

                    for (const tPattern of thumbnailPatterns) {
                        const tMatch = html.match(tPattern);
                        if (tMatch && tMatch[1]) {
                            thumbnailUrl = tMatch[1];
                            break;
                        }
                    }

                    // Download thumbnail locally if available
                    let finalThumbnail = null;
                    const videoId = url.split('/').pop();
                    if (thumbnailUrl) {
                        finalThumbnail = await downloadThumbnail(thumbnailUrl, videoId);
                        if (!finalThumbnail) {
                            finalThumbnail = thumbnailUrl;
                        }
                    }

                    return {
                        title: 'Dailymotion Video',
                        duration: 'Unknown',
                        thumbnail: finalThumbnail,
                        uploader: 'Dailymotion User',
                        view_count: 0,
                        formats: [{
                            quality: 'HD',
                            url: match[1],
                            format_id: 'best'
                        }],
                        platform: 'Dailymotion',
                        id: videoId,
                        extracted_at: new Date().toISOString(),
                        extraction_method: 'html_scraping'
                    };
                }
            }

            logger.warn('HTML scraping did not find video URL, falling back to yt-dlp');
        } catch (htmlError) {
            logger.warn(`HTML scraping failed for Dailymotion: ${htmlError.message}`);
        }

        // Fallback: Try yt-dlp
        logger.info('Trying yt-dlp for Dailymotion (fallback)...');
        const { stdout } = await execAsync(`yt-dlp --force-ipv4 --impersonate chrome --dump-json --no-playlist "${fetchUrl}"`, { timeout: 60000 });

        const lines = stdout.trim().split('\n');
        const jsonLine = lines.find(line => line.trim().startsWith('{'));

        if (jsonLine) {
            const info = JSON.parse(jsonLine);
            logger.info('Successfully extracted Dailymotion video via yt-dlp');

            // Download thumbnail locally
            let finalThumbnail = null;
            if (info.thumbnail) {
                finalThumbnail = await downloadThumbnail(info.thumbnail, info.id);
                if (!finalThumbnail) {
                    finalThumbnail = info.thumbnail;
                }
            }

            return {
                title: info.title || 'Dailymotion Video',
                duration: info.duration ? formatDuration(info.duration) : 'Unknown',
                thumbnail: finalThumbnail,
                uploader: info.uploader || 'Dailymotion User',
                view_count: info.view_count || 0,
                formats: extractFormats(info.formats || []),
                platform: 'Dailymotion',
                id: info.id || url.split('/').pop(),
                extracted_at: new Date().toISOString(),
                extraction_method: 'yt-dlp'
            };
        }

        throw new Error('Could not extract video from Dailymotion page');

    } catch (error) {
        logger.error(`Dailymotion scraping failed: ${error.message}`);
        throw new Error(`Cannot extract Dailymotion video: ${error.message}`);
    }
}

// HTML scraping for Twitch clips (fastest method - clips only, under 5 minutes)
async function scrapeTwitchVideo(url) {
    const fetch = require('node-fetch');

    try {
        logger.info(`Scraping Twitch video from: ${url}`);

        // Validate Twitch clip URL (clips only)
        if (!url.includes('clips.twitch.tv') && !url.includes('/clip/')) {
            throw new Error('Only Twitch clips are supported. Please use a clip URL (clips.twitch.tv)');
        }

        // HTML scraping FIRST (fastest method)
        logger.info('Trying HTML scraping for Twitch...');

        try {
            const response = await fetch(url, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
                    'Cache-Control': 'max-age=0'
                },
                timeout: 30000,
                redirect: 'follow'
            });

            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const html = await response.text();
            const videoPatterns = [
                /"url":"([^"]*\.m3u8[^"]*)"/,
                /"contentUrl":"([^"]+)"/,
                /src="([^"]*twitch[^"]*\.mp4[^"]*)"/
            ];

            for (const pattern of videoPatterns) {
                const match = html.match(pattern);
                if (match && match[1]) {
                    logger.info('Found Twitch clip URL in HTML');

                    // Try to extract thumbnail from HTML
                    let thumbnailUrl = null;
                    const thumbnailPatterns = [
                        /"thumbnailUrl":"([^"]+)"/,
                        /og:image[^>]*content="([^"]+)"/,
                        /<img[^>]*src="([^"]*\.jpg[^"]*)"[^>]*alt="preview"/
                    ];

                    for (const tPattern of thumbnailPatterns) {
                        const tMatch = html.match(tPattern);
                        if (tMatch && tMatch[1]) {
                            thumbnailUrl = tMatch[1];
                            break;
                        }
                    }

                    // Download thumbnail locally
                    let finalThumbnail = null;
                    const videoId = url.split('/').pop();
                    if (thumbnailUrl) {
                        finalThumbnail = await downloadThumbnail(thumbnailUrl, videoId);
                        if (!finalThumbnail) {
                            finalThumbnail = thumbnailUrl;
                        }
                    }

                    // Get actual duration for validation
                    let duration = 'Unknown';
                    try {
                        const { stdout: ytOut } = await execAsync(`yt-dlp --force-ipv4 --impersonate chrome --dump-json --no-playlist "${url}"`, { timeout: 30000 });
                        const lines = ytOut.trim().split('\n');
                        const jsonLine = lines.find(line => line.trim().startsWith('{'));
                        if (jsonLine) {
                            const info = JSON.parse(jsonLine);
                            if (info.duration) {
                                duration = formatDuration(info.duration);
                            }
                        }
                    } catch (e) {
                        logger.warn(`Could not get Twitch duration: ${e.message}`);
                    }

                    return {
                        title: 'Twitch Clip',
                        duration: duration,
                        thumbnail: finalThumbnail,
                        uploader: 'Twitch User',
                        view_count: 0,
                        formats: [{
                            quality: 'HD',
                            url: match[1],
                            format_id: 'best'
                        }],
                        platform: 'Twitch',
                        id: videoId,
                        extracted_at: new Date().toISOString(),
                        extraction_method: 'html_scraping'
                    };
                }
            }

            logger.warn('HTML scraping did not find clip URL, falling back to yt-dlp');
        } catch (htmlError) {
            logger.warn(`HTML scraping failed for Twitch: ${htmlError.message}`);
        }

        // Fallback: Try yt-dlp
        logger.info('Trying yt-dlp for Twitch (fallback)...');
        const { stdout } = await execAsync(`yt-dlp --force-ipv4 --impersonate chrome --dump-json --no-playlist "${url}"`, { timeout: 60000 });

        const lines = stdout.trim().split('\n');
        const jsonLine = lines.find(line => line.trim().startsWith('{'));

        if (jsonLine) {
            const info = JSON.parse(jsonLine);
            logger.info('Successfully extracted Twitch video via yt-dlp');

            // Download thumbnail locally
            let finalThumbnail = null;
            if (info.thumbnail) {
                finalThumbnail = await downloadThumbnail(info.thumbnail, info.id);
                if (!finalThumbnail) {
                    finalThumbnail = info.thumbnail;
                }
            }

            return {
                title: info.title || 'Twitch Clip',
                duration: info.duration ? formatDuration(info.duration) : 'Unknown',
                thumbnail: finalThumbnail,
                uploader: info.uploader || 'Twitch User',
                view_count: info.view_count || 0,
                formats: extractFormats(info.formats || []),
                platform: 'Twitch',
                id: info.id || url.split('/').pop(),
                extracted_at: new Date().toISOString(),
                extraction_method: 'yt-dlp'
            };
        }

        throw new Error('Could not extract clip from Twitch page');

    } catch (error) {
        logger.error(`Twitch scraping failed: ${error.message}`);
        throw new Error(`Cannot extract Twitch clip: ${error.message}`);
    }
}

// Helper function to scrape Instagram video info from HTML
async function scrapeInstagramVideo(url) {
    const fetch = require('node-fetch');

    try {
        logger.info(`Attempting Instagram video extraction from: ${url}`);

        const videoId = url.match(/(?:\/reel\/|\/p\/)([a-zA-Z0-9_-]+)/)?.[1] || url.split('/').filter(Boolean).pop();

        // Multiple user agents to try
        const userAgents = [
            'Mozilla/5.0 (iPhone; CPU iPhone OS 15_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1',
            'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
        ];

        let videoUrl = null;
        let thumbnail = null;

        // Try each user agent
        for (const ua of userAgents) {
            if (videoUrl) break;

            try {
                const response = await fetch(url, {
                    headers: {
                        'User-Agent': ua,
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                        'Accept-Language': 'en-US,en;q=0.9',
                        'Accept-Encoding': 'gzip, deflate',
                        'Referer': 'https://www.instagram.com/',
                        'Connection': 'keep-alive'
                    },
                    timeout: 15000,
                    redirect: 'follow'
                });

                if (!response.ok) continue;

                const html = await response.text();

                // More comprehensive pattern matching
                const patterns = [
                    /property="og:video"\s+content="([^"]+)"/i,
                    /property="og:video:url"\s+content="([^"]+)"/i,
                    /(https:\/\/[^"\s]*\.cdninstagram\.com[^"\s]*\.mp4[^"\s]*)/,
                    /(https:\/\/[^"\s]*scontent[^"\s]*\.mp4[^"\s]*)/,
                    /"video_url":"([^"]+)"/,
                    /"src":"([^"]*\.mp4[^"]*)"/,
                    /src="([^"]*\.mp4[^"]*)"/,
                    /<video[^>]*>[\s\S]*?<source[^>]*src="([^"]+)"/i,
                    /"playbackUrl":"([^"]+)"/,
                    /"url":"([^"]*\.mp4[^"]*)"/,
                    /(https:\/\/[^\s"]+\.mp4\?[^\s"]*)/
                ];

                for (const pattern of patterns) {
                    const match = html.match(pattern);
                    if (match && match[1]) {
                        const potentialUrl = match[1];
                        // Validate it looks like a real video URL
                        if (potentialUrl.includes('.mp4') && potentialUrl.length > 50) {
                            videoUrl = potentialUrl;
                            logger.info(`Found Instagram video URL`);
                            break;
                        }
                    }
                }

                // Extract thumbnail
                const thumbPatterns = [
                    /property="og:image"\s+content="([^"]+)"/i,
                    /"display_url":"([^"]+)"/,
                    /"thumbnail_src":"([^"]+)"/
                ];

                for (const pattern of thumbPatterns) {
                    const match = html.match(pattern);
                    if (match && match[1]) {
                        thumbnail = match[1];
                        break;
                    }
                }

            } catch (fetchError) {
                logger.warn(`Fetch attempt failed: ${fetchError.message}`);
                continue;
            }
        }

        if (!videoUrl) {
            throw new Error('Could not extract Instagram video URL from page');
        }

        logger.info('Successfully extracted Instagram video');

        // Download thumbnail locally
        let finalThumbnail = null;
        if (thumbnail) {
            finalThumbnail = await downloadThumbnail(thumbnail, videoId);
            if (!finalThumbnail) {
                finalThumbnail = thumbnail;
            }
        }

        // Return quality options
        return {
            title: 'Instagram Video',
            duration: 'Unknown',
            thumbnail: finalThumbnail,
            uploader: 'Instagram User',
            view_count: 0,
            formats: [
                {
                    quality: 'HD Video',
                    url: videoUrl,
                    format_id: 'hd',
                    direct_url: videoUrl
                },
                {
                    quality: 'Audio Only',
                    url: videoUrl,
                    format_id: 'audio',
                    direct_url: videoUrl
                }
            ],
            platform: 'Instagram',
            id: videoId,
            extracted_at: new Date().toISOString(),
            extraction_method: 'html_scraping'
        };

    } catch (error) {
        logger.error(`Instagram extraction failed: ${error.message}`);
        throw error;
    }
}

function normalizeInstagramDirectUrl(url) {
    if (!url || typeof url !== 'string') return '';
    return url
        .replace(/\\u0026/g, '&')
        .replace(/\\\//g, '/')
        .replace(/\\\\/g, '\\')
        .trim();
}

function getUrlFileExtension(url) {
    if (!url || typeof url !== 'string') return '';
    try {
        const parsed = new URL(url);
        return path.extname(parsed.pathname || '').replace('.', '').toLowerCase();
    } catch {
        return '';
    }
}

function normalizeImageExt(ext) {
    const value = String(ext || '').replace('.', '').toLowerCase();
    if (value === 'jpg' || value === 'jpeg') return 'jpg';
    if (value === 'png') return 'png';
    if (value === 'webp') return 'webp';
    return '';
}

function decodeHtmlEntities(value) {
    if (!value || typeof value !== 'string') return '';
    return value
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&#x27;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .trim();
}

function pickLargestFromSrcset(srcset = '') {
    const value = String(srcset || '').trim();
    if (!value) return '';

    const parts = value.split(',').map(p => p.trim()).filter(Boolean);
    let bestUrl = '';
    let bestWidth = 0;
    let bestDensity = 0;

    for (const part of parts) {
        const mWidth = part.match(/^(\S+)\s+(\d+)w$/);
        if (mWidth) {
            const width = Number(mWidth[2]) || 0;
            if (width > bestWidth) {
                bestWidth = width;
                bestUrl = mWidth[1];
            }
            continue;
        }

        const mDensity = part.match(/^(\S+)\s+(\d+(?:\.\d+)?)x$/);
        if (mDensity && bestWidth === 0) {
            const density = Number(mDensity[2]) || 0;
            if (density > bestDensity) {
                bestDensity = density;
                bestUrl = mDensity[1];
            }
        }
    }

    return bestUrl;
}

function getUrlDedupKey(url) {
    if (!url || typeof url !== 'string') return '';
    try {
        const parsed = new URL(url);
        return `${parsed.hostname}${parsed.pathname}`;
    } catch {
        return url;
    }
}

function parseInstagramEmbedHtml(html = '') {
    const value = String(html || '');

    const mediaTypeMatch = value.match(/data-media-type="([^"]+)"/i);
    const mediaType = mediaTypeMatch && mediaTypeMatch[1] ? mediaTypeMatch[1] : null;

    const usernameMatch = value.match(/<span\s+class="UsernameText">([^<]+)<\/span>/i);
    const uploader = usernameMatch && usernameMatch[1] ? decodeHtmlEntities(usernameMatch[1]) : null;

    const likesMatch = value.match(/>\s*([0-9][0-9,]*)\s+likes\s*</i);
    const likeCount = likesMatch && likesMatch[1] ? Number(String(likesMatch[1]).replace(/,/g, '')) : 0;

    const images = [];
    const imgTagRe = /<img\s+class="EmbeddedMediaImage"[^>]*>/gi;
    let imgMatch;
    while ((imgMatch = imgTagRe.exec(value)) !== null) {
        const tag = imgMatch[0] || '';
        const srcMatch = tag.match(/\ssrc="([^"]+)"/i);
        const srcsetMatch = tag.match(/\ssrcset="([^"]+)"/i);

        const src = srcMatch && srcMatch[1] ? decodeHtmlEntities(srcMatch[1]) : '';
        const srcset = srcsetMatch && srcsetMatch[1] ? decodeHtmlEntities(srcsetMatch[1]) : '';
        const best = pickLargestFromSrcset(srcset);
        const chosen = best || src;
        if (chosen) images.push(chosen);
    }

    const videos = [];
    const videoSrcMatch = value.match(/<video[^>]*\ssrc="([^"]+\.mp4[^"]*)"/i);
    if (videoSrcMatch && videoSrcMatch[1]) {
        videos.push(decodeHtmlEntities(videoSrcMatch[1]));
    }
    const sourceSrcMatch = value.match(/<source[^>]*\ssrc="([^"]+\.mp4[^"]*)"/i);
    if (sourceSrcMatch && sourceSrcMatch[1]) {
        videos.push(decodeHtmlEntities(sourceSrcMatch[1]));
    }
    const anyMp4Match = value.match(/https?:\/\/[^"'\s]+\.mp4[^"'\s]*/i);
    if (anyMp4Match && anyMp4Match[0]) {
        videos.push(decodeHtmlEntities(anyMp4Match[0]));
    }

    const uniqueImages = [...new Set(images.filter(Boolean))];
    const uniqueVideos = [...new Set(videos.filter(Boolean))];

    return {
        mediaType,
        uploader,
        likeCount,
        images: uniqueImages,
        videos: uniqueVideos
    };
}

async function scrapeInstagramMediaFromEmbed(url) {
    const fetch = require('node-fetch');

    const shortcode = extractInstagramUsername(url);
    if (!shortcode) return null;

    const isReel = /instagram\.com\/reel\//i.test(url) || /instagram\.com\/reels\//i.test(url);
    const kindSegment = isReel ? 'reel' : 'p';
    const baseEmbedUrl = `https://www.instagram.com/${kindSegment}/${shortcode}/embed/captioned/`;

    const userAgents = [
        'Mozilla/5.0 (iPhone; CPU iPhone OS 15_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1',
        'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'curl/8.0.0'
    ];

    const fetchEmbedHtml = async (targetUrl) => {
        for (const ua of userAgents) {
            try {
                const resp = await fetch(targetUrl, {
                    headers: {
                        'User-Agent': ua,
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                        'Accept-Language': 'en-US,en;q=0.9',
                        'Accept-Encoding': 'gzip, deflate',
                        'Referer': 'https://www.instagram.com/',
                        'Connection': 'keep-alive'
                    },
                    timeout: 15000,
                    redirect: 'follow'
                });

                if (!resp.ok) continue;
                const html = await resp.text();
                if (html && html.length > 1000) return html;
            } catch {
                continue;
            }
        }
        return null;
    };

    const firstHtml = await fetchEmbedHtml(baseEmbedUrl);
    if (!firstHtml) return null;

    const firstParsed = parseInstagramEmbedHtml(firstHtml);
    if (!firstParsed?.mediaType) return null;

    // Embed pages for GraphVideo (reels/video posts) usually do not expose direct MP4 URLs.
    // Only accept GraphVideo if we actually found a direct video URL.
    if (firstParsed.mediaType === 'GraphVideo' && (!Array.isArray(firstParsed.videos) || firstParsed.videos.length === 0)) {
        return null;
    }

    const allMedia = [];
    const seenKeys = new Set();

    const addImageUrl = (imgUrl) => {
        const normalized = normalizeInstagramDirectUrl(decodeHtmlEntities(imgUrl));
        if (!normalized) return;
        const key = getUrlDedupKey(normalized);
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        allMedia.push({ media_kind: 'image', direct_url: normalized });
    };

    const addVideoUrl = (vidUrl) => {
        const normalized = normalizeInstagramDirectUrl(decodeHtmlEntities(vidUrl));
        if (!normalized) return;
        const key = getUrlDedupKey(normalized);
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        allMedia.push({ media_kind: 'video', direct_url: normalized });
    };

    if (firstParsed.mediaType === 'GraphSidecar') {
        // Try to enumerate slides via img_index. Stop when we stop discovering new unique media.
        const maxSlidesToTry = 20;
        let consecutiveNoNew = 0;

        for (let i = 1; i <= maxSlidesToTry; i++) {
            const slideHtml = await fetchEmbedHtml(`${baseEmbedUrl}?img_index=${i}`);
            if (!slideHtml) {
                consecutiveNoNew += 1;
                if (consecutiveNoNew >= 3) break;
                continue;
            }

            const parsed = parseInstagramEmbedHtml(slideHtml);
            const beforeCount = allMedia.length;

            (parsed.images || []).forEach(addImageUrl);
            (parsed.videos || []).forEach(addVideoUrl);

            if (allMedia.length === beforeCount) {
                consecutiveNoNew += 1;
                if (consecutiveNoNew >= 3) break;
            } else {
                consecutiveNoNew = 0;
            }
        }

        // If slide enumeration failed, at least fall back to what we saw on the first embed page.
        if (allMedia.length === 0) {
            (firstParsed.images || []).forEach(addImageUrl);
            (firstParsed.videos || []).forEach(addVideoUrl);
        }
    } else {
        (firstParsed.images || []).forEach(addImageUrl);
        (firstParsed.videos || []).forEach(addVideoUrl);
    }

    if (allMedia.length === 0) return null;

    const uploader = firstParsed.uploader || 'Instagram User';
    const title = `Instagram_${shortcode}`;

    const firstImageUrl = allMedia.find(item => item.media_kind === 'image')?.direct_url || null;

    const mediaItems = [];
    for (let idx = 0; idx < allMedia.length; idx++) {
        const item = allMedia[idx];
        const mediaIndex = idx + 1;
        const kind = item.media_kind === 'video' ? 'video' : 'image';
        const mediaExt = kind === 'image' ? 'jpg' : 'mp4';
        const quality = kind === 'image'
            ? `Slide ${mediaIndex} (Image)`
            : `Slide ${mediaIndex} (Video)`;
        const formatId = kind === 'image' ? `ig_img_${mediaIndex}` : `ig_vid_${mediaIndex}`;

        const remoteThumb = kind === 'image'
            ? item.direct_url
            : firstImageUrl;

        let localThumb = null;
        if (remoteThumb) {
            localThumb = await downloadThumbnail(remoteThumb, `${shortcode}_${mediaIndex}`);
        }

        mediaItems.push({
            id: `${shortcode}_${mediaIndex}`,
            media_index: mediaIndex,
            media_kind: kind,
            media_ext: mediaExt,
            quality,
            format: kind === 'image' ? 'JPG' : 'MP4',
            format_id: formatId,
            direct_url: item.direct_url,
            url: item.direct_url,
            thumbnail: localThumb || remoteThumb || null
        });
    }

    const hasImages = mediaItems.some(item => item.media_kind === 'image');
    const hasVideos = mediaItems.some(item => item.media_kind === 'video');
    const isSingleVideo = mediaItems.length === 1 && mediaItems[0].media_kind === 'video';

    const formats = isSingleVideo
        ? [
            {
                quality: 'HD Video',
                format: 'MP4',
                format_id: 'hd',
                media_kind: 'video',
                media_ext: 'mp4',
                media_index: 1,
                direct_url: mediaItems[0].direct_url,
                thumbnail: mediaItems[0].thumbnail
            },
            {
                quality: 'Audio Only',
                format: 'MP3',
                format_id: 'audio',
                media_kind: 'video',
                media_ext: 'mp4',
                media_index: 1,
                direct_url: mediaItems[0].direct_url,
                thumbnail: mediaItems[0].thumbnail
            }
        ]
        : mediaItems.map(item => ({ ...item }));

    return {
        title,
        duration: 'Unknown',
        thumbnail: mediaItems[0]?.thumbnail || null,
        uploader,
        view_count: Number.isFinite(firstParsed.likeCount) ? firstParsed.likeCount : 0,
        formats,
        media_items: mediaItems,
        media_count: mediaItems.length,
        media_type: hasImages && hasVideos ? 'mixed' : (hasImages ? 'image' : 'video'),
        platform: 'Instagram',
        id: shortcode,
        extracted_at: new Date().toISOString(),
        extraction_method: 'embed_scrape'
    };
}

function detectInstagramMediaKind(entry = {}) {
    if (entry && typeof entry.vcodec === 'string' && entry.vcodec !== 'none') return 'video';
    if (entry && typeof entry.duration === 'number' && entry.duration > 0) return 'video';

    const entryFormats = Array.isArray(entry?.formats) ? entry.formats : [];
    if (entryFormats.some(f => f?.vcodec && f.vcodec !== 'none')) return 'video';
    if (entryFormats.some(f => normalizeImageExt(f?.ext || getUrlFileExtension(f?.url)))) return 'image';

    const ext = String(entry?.ext || '').toLowerCase();
    if (normalizeImageExt(ext)) return 'image';
    if (ext === 'mp4' || ext === 'webm' || ext === 'mkv' || ext === 'mov') return 'video';

    const directUrl = normalizeInstagramDirectUrl(entry?.url || '');
    const urlExt = getUrlFileExtension(directUrl);
    if (normalizeImageExt(urlExt)) return 'image';
    if (urlExt === 'mp4' || urlExt === 'webm' || urlExt === 'mkv' || urlExt === 'mov') return 'video';

    return 'video';
}

function pickBestInstagramDirectUrl(entry = {}, mediaKind = 'video') {
    const entryFormats = Array.isArray(entry?.formats) ? entry.formats : [];

    if (mediaKind === 'video' && entryFormats.length > 0) {
        // Prefer muxed formats (audio+video) to avoid "no audio" downloads when using direct_url.
        const muxedCandidates = entryFormats.filter(f => f?.url && f.vcodec !== 'none' && f.acodec !== 'none');
        const videoOnlyCandidates = entryFormats.filter(f => f?.url && f.vcodec !== 'none');

        const videoCandidates = (muxedCandidates.length > 0 ? muxedCandidates : videoOnlyCandidates)
            .sort((a, b) => {
                const byHeight = (b?.height || 0) - (a?.height || 0);
                if (byHeight !== 0) return byHeight;
                return (b?.tbr || 0) - (a?.tbr || 0);
            });

        if (videoCandidates.length > 0) {
            return normalizeInstagramDirectUrl(videoCandidates[0].url);
        }
    }

    if (mediaKind === 'image' && entryFormats.length > 0) {
        const imageCandidate = entryFormats.find(f => {
            if (!f?.url) return false;
            const ext = normalizeImageExt(f.ext || getUrlFileExtension(f.url));
            return Boolean(ext);
        });

        if (imageCandidate?.url) {
            return normalizeInstagramDirectUrl(imageCandidate.url);
        }
    }

    return normalizeInstagramDirectUrl(entry?.url || '');
}

async function buildInstagramResultFromYtDlpInfo(info, sourceUrl) {
    if (!info || typeof info !== 'object') return null;

    const shortcode = extractInstagramUsername(sourceUrl) || info.id || new Date().getTime().toString();
    const rawEntries = Array.isArray(info.entries) ? info.entries : [];
    const baseEntries = rawEntries.length > 0 ? rawEntries : [info];

    const mediaItems = [];

    for (let idx = 0; idx < baseEntries.length; idx++) {
        const entry = baseEntries[idx] || {};
        const mediaIndex = idx + 1;
        const mediaKind = detectInstagramMediaKind(entry);
        const directUrl = pickBestInstagramDirectUrl(entry, mediaKind);
        if (!directUrl) continue;

        const rawExt = String(entry.ext || getUrlFileExtension(directUrl) || '').toLowerCase();
        const imageExt = normalizeImageExt(rawExt);
        const mediaExt = mediaKind === 'image' ? (imageExt || 'jpg') : 'mp4';
        const height = Number(entry.height || 0) || null;
        const width = Number(entry.width || 0) || null;

        const quality = mediaKind === 'image'
            ? `Slide ${mediaIndex} (Image)`
            : `Slide ${mediaIndex} (${height ? `${height}p Video` : 'Video'})`;

        mediaItems.push({
            id: entry.id || `${shortcode}_${mediaIndex}`,
            media_index: mediaIndex,
            media_kind: mediaKind,
            media_ext: mediaExt,
            quality,
            format: mediaKind === 'image' ? mediaExt.toUpperCase() : 'MP4',
            format_id: mediaKind === 'image' ? `ig_img_${mediaIndex}` : `ig_vid_${mediaIndex}`,
            direct_url: directUrl,
            url: directUrl,
            thumbnail: entry.thumbnail || info.thumbnail || null,
            width,
            height,
            duration: mediaKind === 'video' && entry.duration
                ? formatDuration(entry.duration)
                : null
        });
    }

    if (mediaItems.length === 0) {
        return null;
    }

    const hasImages = mediaItems.some(item => item.media_kind === 'image');
    const hasVideos = mediaItems.some(item => item.media_kind === 'video');
    const isSingleVideo = mediaItems.length === 1 && mediaItems[0].media_kind === 'video';

    const formats = isSingleVideo
        ? [
            {
                quality: 'HD Video',
                format: 'MP4',
                format_id: 'hd',
                media_kind: 'video',
                media_ext: 'mp4',
                media_index: 1,
                direct_url: mediaItems[0].direct_url,
                thumbnail: mediaItems[0].thumbnail
            },
            {
                quality: 'Audio Only',
                format: 'MP3',
                format_id: 'audio',
                media_kind: 'video',
                media_ext: 'mp4',
                media_index: 1,
                direct_url: mediaItems[0].direct_url,
                thumbnail: mediaItems[0].thumbnail
            }
        ]
        : mediaItems.map(item => ({ ...item }));

    let finalThumbnail = mediaItems[0].thumbnail || info.thumbnail || null;
    if (finalThumbnail) {
        const downloadedThumb = await downloadThumbnail(finalThumbnail, shortcode);
        if (downloadedThumb) {
            finalThumbnail = downloadedThumb;
        }
    }

    const resultDuration = info.duration
        ? formatDuration(info.duration)
        : (isSingleVideo ? (mediaItems[0].duration || 'Unknown') : 'Unknown');

    return {
        title: info.title || info.description || 'Instagram Post',
        duration: resultDuration,
        thumbnail: finalThumbnail,
        uploader: info.uploader || info.uploader_id || 'Instagram User',
        view_count: info.view_count || info.like_count || 0,
        formats,
        media_items: mediaItems.map(item => ({
            ...item,
            thumbnail: item.thumbnail || finalThumbnail
        })),
        media_count: mediaItems.length,
        media_type: hasImages && hasVideos ? 'mixed' : (hasImages ? 'image' : 'video'),
        platform: 'Instagram',
        id: info.id || shortcode,
        extracted_at: new Date().toISOString(),
        extraction_method: 'yt-dlp'
    };
}

// Helper function to extract Instagram username from URL
function extractInstagramUsername(url) {
    try {
        const match = url.match(/instagram\.com\/(?:p|reel|reels)\/([a-zA-Z0-9_-]+)/);
        if (match) {
            return match[1]; // Return the post ID
        }
        return null;
    } catch (error) {
        return null;
    }
}

// Helper function to fetch Instagram video via self-hosted API (replaces RapidAPI)
async function fetchInstagramViaRapidAPI(url) {
    const http = require('http');

    return new Promise((resolve, reject) => {
        const postData = JSON.stringify({ url: url });

        const options = {
            method: 'POST',
            hostname: 'localhost',
            port: PORT,
            path: '/api/instagram/links',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData)
            },
            timeout: 30000
        };

        const req = http.request(options, function (res) {
            const chunks = [];

            res.on('data', function (chunk) {
                chunks.push(chunk);
            });

            res.on('end', function () {
                try {
                    if (res.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) {
                        return reject(new Error(`Self-hosted API HTTP ${res.statusCode}`));
                    }

                    const body = Buffer.concat(chunks);
                    const data = JSON.parse(body.toString());

                    // API returns an array (same format as RapidAPI)
                    if (!Array.isArray(data) || data.length === 0 || !data[0].urls || data[0].urls.length === 0) {
                        return reject(new Error('No video found in API response'));
                    }

                    const result = data[0];
                    const videoUrl = result.urls.find(u => u?.url && String(u.url).includes('.mp4'))?.url || result.urls[0].url;
                    const thumbnail = result.pictureUrl || null;
                    const caption = result.meta?.title || 'Instagram Video';
                    const uploader = result.meta?.username || 'Instagram User';
                    const shortcode = result.meta?.shortcode || url.split('/').filter(Boolean).pop();

                    logger.info('Successfully fetched Instagram video via self-hosted API: ' + caption.substring(0, 50));

                    resolve({
                        title: caption || 'Instagram Video',
                        duration: result.meta?.duration || 'Unknown',
                        thumbnail: thumbnail,
                        uploader: uploader,
                        view_count: result.meta?.viewCount || result.meta?.likeCount || 0,
                        formats: [
                            {
                                quality: 'HD Video',
                                url: videoUrl,
                                format_id: 'hd',
                                direct_url: videoUrl
                            },
                            {
                                quality: 'Audio Only',
                                url: videoUrl,
                                format_id: 'audio',
                                direct_url: videoUrl
                            }
                        ],
                        platform: 'Instagram',
                        id: shortcode,
                        extracted_at: new Date().toISOString(),
                        extraction_method: 'self-hosted'
                    });
                } catch (parseError) {
                    reject(new Error('Self-hosted API response parse error: ' + parseError.message));
                }
            });
        });

        req.on('error', (error) => {
            reject(new Error('Self-hosted API request failed: ' + error.message));
        });

        req.on('timeout', () => {
            req.abort();
            reject(new Error('Self-hosted API request timeout'));
        });

        req.write(postData);
        req.end();
    });
}

// Helper function to resolve Facebook share URLs to actual video URLs
async function resolveFacebookUrl(url) {
    const fetch = require('node-fetch');

    try {
        let currentUrl = url;

        // Follow a few HTTP redirects (share links, fb.watch, etc) to get a canonical URL.
        // Keep this lightweight: we don't need page HTML here, just the Location chain.
        for (let i = 0; i < 5; i++) {
            let parsed;
            try {
                parsed = new URL(currentUrl);
            } catch {
                return url;
            }

            const hostname = parsed.hostname.toLowerCase();
            if (!hostname.includes('facebook.com') && !hostname.includes('fb.watch')) {
                return currentUrl; // Not Facebook, return as-is
            }

            const response = await fetch(currentUrl, {
                method: 'GET',
                redirect: 'manual',
                headers: {
                    // Facebook sometimes returns an error page for very specific UAs; a generic UA is more reliable.
                    'User-Agent': 'Mozilla/5.0',
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Accept-Language': 'en-US,en;q=0.9'
                },
                timeout: 15000
            });

            const location = response.headers.get('location');
            const isRedirect = response.status >= 300 && response.status < 400;

            if (isRedirect && location) {
                currentUrl = new URL(location, currentUrl).toString();
                continue;
            }

            return currentUrl;
        }

        return currentUrl;

    } catch (error) {
        logger.warn(`Facebook URL resolution failed: ${error.message}, using original URL`);
        return url; // Return original URL if resolution fails
    }
}

// Helper function to extract Twitter/X video using third-party API (for age-restricted content)
async function scrapeTwitterVideo(url) {
    const fetch = require('node-fetch');

    try {
        logger.info(`Attempting to extract Twitter video using third-party API: ${url}`);

        // Use fxtwitter.com API which bypasses age restrictions
        const tweetId = url.match(/status\/(\d+)/)?.[1];
        if (!tweetId) {
            throw new Error('Invalid Twitter URL format');
        }

        // Try fxtwitter API
        const apiUrl = `https://api.fxtwitter.com/status/${tweetId}`;
        const response = await fetch(apiUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            },
            timeout: 30000
        });

        if (!response.ok) {
            throw new Error(`API returned ${response.status}`);
        }

        const data = await response.json();
        const tweet = data.tweet;

        if (!tweet || !tweet.media || !tweet.media.videos || tweet.media.videos.length === 0) {
            throw new Error('No video found in tweet');
        }

        const videos = tweet.media.videos;
        const formats = videos.map((video, index) => ({
            quality: video.height >= 720 ? 'HD Video' : 'SD Video',
            format: 'MP4',
            format_id: `twitter-${video.height || index}`,
            height: video.height,
            direct_url: video.url,
            has_direct_url: true
        }));

        return {
            title: tweet.text?.substring(0, 100) || 'Twitter Video',
            duration: videos[0].duration ? formatDuration(videos[0].duration) : 'Unknown',
            thumbnail: tweet.media.photos?.[0]?.url || videos[0].thumbnail_url || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23667eea" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3ETwitter Video%3C/text%3E%3C/svg%3E',
            uploader: tweet.author?.name || 'Twitter User',
            view_count: tweet.views || 0,
            formats: formats,
            platform: 'Twitter/X',
            id: tweetId,
            extracted_at: new Date().toISOString(),
            extraction_method: 'fxtwitter_api'
        };

    } catch (error) {
        logger.error(`Twitter third-party API extraction failed: ${error.message}`);
        throw error;
    }
}

// Helper function to extract video info with validation
async function getVideoInfo(url) {
    try {
        // Clean URL - remove any extra whitespace or duplicates
        let cleanUrl = url.trim();

        // Strip Bilibili title from share URLs (format: 【title】 URL)
        if (cleanUrl.includes('bilibili.com') || cleanUrl.includes('b23.tv')) {
            // Extract just the URL part if there's a title before it
            // Bilibili share URLs come as: 【title】 https://bilibili.com/...
            const urlMatch = cleanUrl.match(/(https?:\/\/[^\s]+)/);
            if (urlMatch) {
                cleanUrl = urlMatch[1];
                logger.info('Bilibili: Stripped title from share URL');
            }
        }

        // Remove extra whitespace
        cleanUrl = cleanUrl.replace(/\s+/g, '');

        // Validate URL after cleaning/stripping
        const validation = validateUrl(cleanUrl);
        if (!validation.valid) {
            throw new Error(validation.error);
        }

        // Strip Instagram tracking parameters to bypass anti-scraping measures
        if (cleanUrl.includes('instagram.com')) {
            // Remove all query parameters from Instagram URLs
            // Instagram tracking params like ?igsh=, ?utm_source, etc. trigger anti-bot measures
            cleanUrl = cleanUrl.split('?')[0];
            logger.info('Instagram URL: Removed tracking parameters to bypass anti-scraping');
        }

        // Avoid duplicate work for the same URL (info + download within a short window)
        const now = Date.now();
        const cached = videoInfoCache.get(cleanUrl);
        if (cached && cached.expiresAt > now) {
            return cached.value;
        }
        const inflight = videoInfoInFlight.get(cleanUrl);
        if (inflight) {
            return await inflight;
        }

        const resolveInfo = (async () => {

        // Instagram Stories: require authenticated cookies.
        // We can support them when cookies are configured on the server.
        const isInstagramStory = cleanUrl.includes('instagram.com/stories/');
        if (isInstagramStory) {
            const fallbackCookiesPath = path.join(__dirname, 'instagram_cookies.txt');
            const cookiesPath = getInstagramCookiesFilePath() || fallbackCookiesPath;
            const hasCookies = (() => {
                try {
                    return Boolean(cookiesPath) && fs.existsSync(cookiesPath);
                } catch {
                    return false;
                }
            })();

            if (!hasCookies) {
                throw new Error('Instagram Stories require Instagram cookies on the server. Please configure INSTAGRAM_COOKIES_FILE and try again.');
            }
        }

        // Get hostname for checks
        const hostname = new URL(cleanUrl).hostname.toLowerCase();
        const attempted = {
            instagramHtml: false,
            instagramRapidApi: false
        };

        // HTML scraping FIRST for all platforms (fastest method)
        // Chinese platforms and streaming sites prioritize HTML scraping

        // Bilibili - HTML scraping first (fastest)
        if (hostname.includes('bilibili.com') || hostname.includes('b23.tv')) {
            logger.info('Using HTML scraping for Bilibili (fastest method)...');
            try {
                return await scrapeBilibiliVideo(cleanUrl);
            } catch (scrapingError) {
                // If the Bilibili scraper produced a clear user-facing reason, don't mask it by
                // falling back to yt-dlp (which is often blocked on VPS IPs).
                if (typeof scrapingError?.message === 'string' && scrapingError.message.startsWith('Bilibili:')) {
                    throw scrapingError;
                }
                logger.warn(`Bilibili HTML scraping failed, trying yt-dlp: ${scrapingError.message}`);
            }
        }

        // Dailymotion - HTML scraping first (fastest)
        if (hostname.includes('dailymotion.com') || hostname.includes('dai.ly')) {
            logger.info('Using HTML scraping for Dailymotion (fastest method)...');
            try {
                return await scrapeDailymotionVideo(cleanUrl);
            } catch (scrapingError) {
                logger.warn(`Dailymotion HTML scraping failed, trying yt-dlp: ${scrapingError.message}`);
            }
        }

        // Twitch - HTML scraping first (fastest)
        if (hostname.includes('twitch.tv')) {
            logger.info('Using HTML scraping for Twitch (fastest method)...');
            try {
                return await scrapeTwitchVideo(cleanUrl);
            } catch (scrapingError) {
                logger.warn(`Twitch HTML scraping failed, trying yt-dlp: ${scrapingError.message}`);
            }
        }

        // For Reddit, use JSON API (no auth required)
        if (hostname.includes('reddit.com')) {
            return await getRedditVideoInfo(cleanUrl);
        }

        // For Facebook, check for share URLs and use HTML scraping
        if (hostname.includes('facebook.com') || hostname.includes('fb.watch')) {
            // Facebook share URLs need HTML scraping because yt-dlp can't access them
            if (cleanUrl.includes('/share/p/') || cleanUrl.includes('/share/r/') || cleanUrl.includes('/share/v/')) {
                logger.info('Facebook share URL detected, resolving then extracting...');
                const resolved = await resolveFacebookUrl(cleanUrl);
                if (resolved && resolved !== cleanUrl) {
                    cleanUrl = resolved;
                    logger.info(`Facebook share URL resolved to: ${cleanUrl}`);
                }
                return await scrapeFacebookVideo(cleanUrl);
            }

            cleanUrl = await resolveFacebookUrl(cleanUrl);
            logger.info(`Using resolved Facebook URL: ${cleanUrl}`);
        }

        // For other platforms, try yt-dlp first, then HTML scraping as fallback (YouTube)
        let info;

        // For YouTube and Instagram, use HTML scraping first (faster and no auth needed)
        if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) {
            logger.info('Using HTML scraping for YouTube (no auth required)...');
            try {
                return await scrapeYouTubeVideo(cleanUrl);
            } catch (scrapingError) {
                logger.warn(`YouTube HTML scraping failed, trying yt-dlp: ${scrapingError.message}`);
                // Fall back to yt-dlp if HTML scraping fails
            }
        }

        // For Instagram: Always use yt-dlp (HTML scraping returns expired URLs that result in 0-12 byte files)
        if (hostname.includes('instagram.com')) {
            const isInstagramPost = /instagram\.com\/p\//i.test(cleanUrl);
            const isInstagramReel = /instagram\.com\/reel\//i.test(cleanUrl) || /instagram\.com\/reels\//i.test(cleanUrl);
            if (isInstagramPost) {
                logger.info('Instagram post detected: using yt-dlp to support image/carousel slides.');
            } else {
                logger.info('Instagram: Using yt-dlp directly (HTML scraping returns expired URLs)');
            }

            let instagramYtDlpError = null;

            // Step 2: Try yt-dlp WITHOUT cookies (supports reels, single images, and carousels)
            logger.info('Step 2/3: Trying yt-dlp WITHOUT cookies (fallback)...');
            try {
                const command = `yt-dlp --force-ipv4 --dump-single-json --restrict-filenames --no-warnings "${cleanUrl}"`;
                const { stdout } = await execAsync(command, { timeout: 30000 });

                const lines = stdout.trim().split('\n');
                const jsonLine = lines.find(line => line.trim().startsWith('{'));
                if (jsonLine) {
                    info = JSON.parse(jsonLine);
                    logger.info('Instagram: yt-dlp without cookies succeeded (Step 2/3)');
                } else {
                    throw new Error('No JSON output from yt-dlp');
                }
            } catch (ytdlpError) {
                instagramYtDlpError = ytdlpError;
                logger.warn(`Step 2/3 failed: yt-dlp without cookies: ${ytdlpError.message}`);

                // Step 3: Try yt-dlp WITH cookies (final fallback)
                logger.info('Step 3/3: Trying yt-dlp WITH cookies (final fallback for restricted content)...');
                try {
                    const fallbackCookiesPath = path.join(__dirname, 'instagram_cookies.txt');
                    const cookiesPath = getInstagramCookiesFilePath() || fallbackCookiesPath;
                    const cookiesArg = (cookiesPath && fs.existsSync(cookiesPath)) ? `--cookies "${cookiesPath}"` : '';

                    if (!cookiesArg) {
                        throw new Error('Instagram cookies file not found');
                    }

                    const commandWithCookies = `yt-dlp --force-ipv4 ${cookiesArg} --dump-single-json --restrict-filenames --no-warnings "${cleanUrl}"`;
                    const { stdout: cookieStdout } = await execAsync(commandWithCookies, { timeout: 30000 });

                    const lines = cookieStdout.trim().split('\n');
                    const jsonLine = lines.find(line => line.trim().startsWith('{'));
                    if (jsonLine) {
                        info = JSON.parse(jsonLine);
                        logger.info('Instagram: yt-dlp with cookies succeeded (Step 3/3)');
                    } else {
                        throw new Error('No JSON output from yt-dlp with cookies');
                    }
                } catch (cookieError) {
                    instagramYtDlpError = cookieError;
                    logger.error(`Step 3/3 failed: yt-dlp with cookies: ${cookieError.message}`);
                }
            }

            // Final fallback: for image-only posts/carousels where yt-dlp returns no formats/JSON,
            // scrape the public embed page to extract direct image URLs.
            if (!info && (isInstagramPost || isInstagramReel)) {
                logger.info('Step 4/4: Trying Instagram embed scrape (last-resort fallback)...');
                try {
                    const embedResult = await scrapeInstagramMediaFromEmbed(cleanUrl);
                    if (embedResult) {
                        logger.info('Instagram: embed scrape succeeded (Step 4/4)');
                        return embedResult;
                    }
                    logger.warn('Step 4/4 failed: embed scrape returned no media');
                } catch (embedError) {
                    logger.warn(`Step 4/4 failed: embed scrape error: ${embedError.message}`);
                }
            }

            if (!info) {
                throw new Error(`All Instagram download methods failed. Last error: ${instagramYtDlpError ? instagramYtDlpError.message : 'unknown error'}`);
            }
        }

        if (!info) {
            try {
                const authArgs = getYtDlpAuthArgs(cleanUrl);
            const command = `yt-dlp --force-ipv4 --impersonate chrome ${authArgs} --dump-json --no-playlist --restrict-filenames --write-subs --write-thumbnail "${cleanUrl}"`;

            const { stdout, stderr } = await execAsync(command, { timeout: 180000 }); // Increased to 3 minutes

            if (stderr) {
                logger.warn(`yt-dlp stderr for ${url}: ${stderr}`);
            }

            const lines = stdout.trim().split('\n');
            const jsonLine = lines.find(line => line.trim().startsWith('{'));
            if (!jsonLine) {
                throw new Error('No JSON output from yt-dlp');
            }

            info = JSON.parse(jsonLine);
        } catch (ytdlpError) {
            // If yt-dlp fails for Twitter/X (age-restricted content), use third-party API
            if (hostname.includes('twitter.com') || hostname.includes('x.com')) {
                logger.warn(`yt-dlp failed for Twitter, trying HTML scraping: ${ytdlpError.message}`);
                try {
                    return await scrapeTwitterVideo(cleanUrl);
                } catch (scrapingError) {
                    logger.error(`Twitter HTML scraping failed, all methods exhausted: ${scrapingError.message}`);
                }
            }

            // If yt-dlp fails for Facebook, try HTML scraping then custom API
            if (hostname.includes('facebook.com') || hostname.includes('fb.watch')) {
                logger.warn(`yt-dlp failed for Facebook, trying HTML scraping: ${ytdlpError.message}`);
                try {
                    return await scrapeFacebookVideo(cleanUrl);
                } catch (scrapingError) {
                    logger.error(`Facebook HTML scraping failed, all methods exhausted: ${scrapingError.message}`);
                }
            }

            // If yt-dlp fails for TikTok, try custom API
            if (hostname.includes('tiktok.com')) {
                logger.warn(`yt-dlp failed for TikTok, trying custom API: ${ytdlpError.message}`);
                try {
                    const fetch = require('node-fetch');
                    const response = await fetch(`http://localhost:${PORT}/api/tiktok/info?url=${encodeURIComponent(cleanUrl)}`);
                    const data = await response.json();

                    if (data && data[0] && data[0].urls && data[0].urls.length > 0) {
                        logger.info('✅ TikTok: Custom API succeeded');
                        return {
                            title: data[0].meta.title || 'TikTok Video',
                            duration: data[0].meta.duration ? formatDuration(data[0].meta.duration) : 'Unknown',
                            thumbnail: data[0].pictureUrl || null,
                            uploader: data[0].meta.username || 'Unknown',
                            view_count: data[0].meta.viewCount || 0,
                            formats: data[0].urls.map(u => ({ direct_url: u.url, quality: u.quality })),
                            platform: 'TikTok',
                            id: data[0].meta.videoId,
                            extracted_at: new Date().toISOString()
                        };
                    }
                } catch (apiError) {
                    logger.error(`TikTok custom API failed, all methods exhausted: ${apiError.message}`);
                }
            }

            // If yt-dlp fails for LinkedIn, try custom API
            if (hostname.includes('linkedin.com')) {
                logger.warn(`yt-dlp failed for LinkedIn, trying custom API: ${ytdlpError.message}`);
                try {
                    const fetch = require('node-fetch');
                    const response = await fetch(`http://localhost:${PORT}/api/linkedin/info?url=${encodeURIComponent(cleanUrl)}`);
                    const data = await response.json();

                    if (data && data[0] && data[0].urls && data[0].urls.length > 0) {
                        logger.info('✅ LinkedIn: Custom API succeeded');
                        return {
                            title: data[0].meta.title || 'LinkedIn Video',
                            duration: data[0].meta.duration ? formatDuration(data[0].meta.duration) : 'Unknown',
                            thumbnail: data[0].pictureUrl || null,
                            uploader: data[0].meta.username || 'Unknown',
                            view_count: data[0].meta.viewCount || 0,
                            formats: data[0].urls.map(u => ({ url: u.url, quality: u.quality })),
                            platform: 'LinkedIn',
                            id: data[0].meta.videoId,
                            extracted_at: new Date().toISOString()
                        };
                    }
                } catch (apiError) {
                    logger.error(`LinkedIn custom API failed, all methods exhausted: ${apiError.message}`);
                }
            }

            // If yt-dlp fails for Bilibili, try HTML scraping
            if (hostname.includes('bilibili.com') || hostname.includes('b23.tv')) {
                logger.warn(`yt-dlp failed for Bilibili, trying HTML scraping: ${ytdlpError.message}`);
                try {
                    return await scrapeBilibiliVideo(cleanUrl);
                } catch (scrapingError) {
                    logger.error(`Bilibili HTML scraping failed, all methods exhausted: ${scrapingError.message}`);
                }
            }

            // If yt-dlp fails for Dailymotion, try HTML scraping
            if (hostname.includes('dailymotion.com') || hostname.includes('dai.ly')) {
                logger.warn(`yt-dlp failed for Dailymotion, trying HTML scraping: ${ytdlpError.message}`);
                try {
                    return await scrapeDailymotionVideo(cleanUrl);
                } catch (scrapingError) {
                    logger.error(`Dailymotion HTML scraping failed, all methods exhausted: ${scrapingError.message}`);
                }
            }

            // If yt-dlp fails for Twitch, try HTML scraping
            if (hostname.includes('twitch.tv')) {
                logger.warn(`yt-dlp failed for Twitch, trying HTML scraping: ${ytdlpError.message}`);
                try {
                    return await scrapeTwitchVideo(cleanUrl);
                } catch (scrapingError) {
                    logger.error(`Twitch HTML scraping failed, all methods exhausted: ${scrapingError.message}`);
                }
            }

            // If yt-dlp fails for YouTube, try HTML scraping as last resort
            if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) {
                logger.warn(`yt-dlp failed for YouTube, trying HTML scraping: ${ytdlpError.message}`);
                return await scrapeYouTubeVideo(cleanUrl);
            }

            // Instagram errors are handled in the Instagram-specific section above (3-step cascading flow)
            // No fallback needed here for Instagram since it's already comprehensive
            if (hostname.includes('instagram.com')) {
                logger.error(`Instagram download failed after trying all methods: ${ytdlpError.message}`);
                throw new Error(`Instagram download failed. This is unexpected as the 3-step flow should have handled it.`);
            }

                throw ytdlpError;
            }
        }

        if (hostname.includes('instagram.com')) {
            const instagramResult = await buildInstagramResultFromYtDlpInfo(info, cleanUrl);
            if (instagramResult) {
                return instagramResult;
            }
        }

        const thumbnailUrl = info.thumbnail || (info.thumbnails && info.thumbnails[0] ? info.thumbnails[0].url : null);

        // Download thumbnail locally for better loading
        let finalThumbnail = null;
        if (thumbnailUrl) {
            finalThumbnail = await downloadThumbnail(thumbnailUrl, info.id);
            // If local download fails, use remote URL as fallback
            if (!finalThumbnail) {
                finalThumbnail = thumbnailUrl;
            }
        }

        const result = {
            title: info.title || 'Unknown Title',
            duration: info.duration ? formatDuration(info.duration) : 'Unknown',
            thumbnail: finalThumbnail || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23667eea" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3ENo Preview%3C/text%3E%3C/svg%3E',
            uploader: info.uploader || 'Unknown',
            view_count: info.view_count || 0,
            formats: extractFormats(info.formats || []),
            platform: detectPlatform(url),
            id: info.id,
            upload_date: info.upload_date,
            extracted_at: new Date().toISOString()
        };

        logger.info(`Video info extracted: ${result.title.substring(0, 50)}... (${result.platform})`);
        return result;
        })();

        videoInfoInFlight.set(cleanUrl, resolveInfo);
        try {
            const resolved = await resolveInfo;
            if (resolved) {
                videoInfoCache.set(cleanUrl, { value: resolved, expiresAt: Date.now() + VIDEO_INFO_CACHE_TTL_MS });
            }
            return resolved;
        } finally {
            videoInfoInFlight.delete(cleanUrl);
        }
    } catch (error) {
        logger.error(`Video info extraction failed for ${url}:`, error);

        // Preserve explicit user-friendly Facebook errors.
        if (typeof error?.message === 'string' && error.message.startsWith('Facebook')) {
            throw error;
        }
        // Preserve explicit user-friendly Bilibili errors (we craft these in scrapeBilibiliVideo).
        if (typeof error?.message === 'string' && error.message.startsWith('Bilibili:')) {
            throw error;
        }
        // Preserve explicit user-friendly Instagram Story errors.
        if (typeof error?.message === 'string' && error.message.startsWith('Instagram Stories')) {
            throw error;
        }

        const normalizeErrorLine = (raw = '') => {
            if (typeof raw !== 'string') return '';

            const lines = raw
                .replace(/\x1B\[[0-9;]*[A-Za-z]/g, '')
                .replace(/^Command failed:[^\n]*\n?/i, '')
                .split('\n')
                .map(line => line.trim())
                .filter(line =>
                    line &&
                    !line.startsWith('at ') &&
                    !line.toLowerCase().startsWith('node:') &&
                    !line.toLowerCase().includes('[generic] falling back on generic information extractor')
                );

            const preferred = lines.find(line =>
                /(^error:|login required|unsupported url|not found|private|blocked|forbidden|age-restricted|copyright|timeout|authentication|cookies)/i.test(line)
            ) || lines[0] || '';

            return preferred.replace(/^error:\s*/i, '').trim();
        };

        // Some child_process errors carry useful hints in stderr/stack, not always in message.
        const combinedErrorText = [
            typeof error?.message === 'string' ? error.message : '',
            typeof error?.stderr === 'string' ? error.stderr : '',
            typeof error?.stack === 'string' ? error.stack : ''
        ].join('\n');
        const errorMsg = combinedErrorText.toLowerCase();

        let detectedPlatform = 'Unknown';
        try {
            detectedPlatform = detectPlatform(url);
        } catch {}

        const isFacebook = detectedPlatform === 'Facebook' || errorMsg.includes('facebook');
        const isInstagram = detectedPlatform === 'Instagram' || errorMsg.includes('instagram');
        const isTikTok = detectedPlatform === 'TikTok' || errorMsg.includes('tiktok');

        let userFriendlyMessage =
            normalizeErrorLine(error?.message) ||
            normalizeErrorLine(error?.stderr) ||
            'This video cannot be downloaded due to platform restrictions. Please try another video.';

        // TikTok-specific errors (10231 is commonly returned for region restrictions).
        if (isTikTok && (errorMsg.includes('10231') || errorMsg.includes('cross_border_violation'))) {
            userFriendlyMessage = 'This TikTok video is region-restricted and cannot be downloaded from our server location. Please try another video.';
        } else if (isTikTok && errorMsg.includes('ip address is blocked')) {
            userFriendlyMessage = 'TikTok is blocking our server IP right now. Please try another video or try again later.';
        }

        // Facebook-specific errors (share links / reels often require login).
        else if (isFacebook && (
            errorMsg.includes('login required') ||
            errorMsg.includes('login wall') ||
            errorMsg.includes('cookies') ||
            errorMsg.includes('authentication') ||
            errorMsg.includes('facebook.com/login') ||
            errorMsg.includes('/login/?next=')
        )) {
            userFriendlyMessage = 'Facebook extraction failed: Facebook login required: this video is behind a login wall (common for Reels/share links).';
        } else if (isFacebook && (errorMsg.includes('blocked automated access') || errorMsg.includes('error page') || errorMsg.includes('cannot parse data') || errorMsg.includes('no video urls'))) {
            userFriendlyMessage = 'Facebook extraction failed: Facebook may be blocking automated access or this link type is not supported.';
        }

        // Instagram-specific errors.
        else if ((isInstagram && (errorMsg.includes('login') || errorMsg.includes('not accessible'))) ||
            errorMsg.includes('csrf token') || errorMsg.includes('empty media response')) {
            userFriendlyMessage = 'Instagram extraction failed: this content may require login or may be restricted by privacy settings.';
        } else if (errorMsg.includes('age-restricted') || errorMsg.includes('inappropriate') || errorMsg.includes('unavailable for certain audiences')) {
            userFriendlyMessage = 'This content is age-restricted and cannot be downloaded.';
        } else if (errorMsg.includes('private') || errorMsg.includes('deleted')) {
            userFriendlyMessage = 'This video is private or has been deleted.';
        } else if (errorMsg.includes('not found') || errorMsg.includes('no video') || errorMsg.includes('404')) {
            userFriendlyMessage = 'Video not found. Please check the URL and try again.';
        } else if (errorMsg.includes('timeout') || errorMsg.includes('enotfound')) {
            userFriendlyMessage = 'Connection timeout. Please check your internet and try again.';
        } else if (errorMsg.includes('geo') || errorMsg.includes('region') || errorMsg.includes('country')) {
            userFriendlyMessage = 'This video is not available in your region.';
        } else if (errorMsg.includes('copyright') || errorMsg.includes('dmca')) {
            userFriendlyMessage = 'This video cannot be downloaded due to copyright restrictions.';
        }

        throw new Error(userFriendlyMessage);
    }
}

// Helper function to format duration
function formatDuration(seconds) {
    if (!seconds) return 'Unknown';
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    
    if (hours > 0) {
        return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
}



// Helper function to download and save thumbnail locally with retry logic
async function downloadThumbnail(thumbnailUrl, videoId, retries = 3) {
    if (!thumbnailUrl || thumbnailUrl.startsWith('data:')) {
        return null;
    }

    try {
        const fetch = require('node-fetch');
        const crypto = require('crypto');
        const path = require('path');

        // Create thumbnails directory if it doesn't exist
        const thumbnailsDir = path.join(__dirname, 'downloads', 'thumbnails');
        if (!fs.existsSync(thumbnailsDir)) {
            fs.mkdirSync(thumbnailsDir, { recursive: true });
        }

        // Generate unique filename; normalize query tokens to improve cache hits for CDNs
        const stableKey = getUrlDedupKey(thumbnailUrl) || thumbnailUrl;
        const hash = crypto.createHash('md5').update(`${videoId}:${stableKey}`).digest('hex');
        const ext = thumbnailUrl.match(/\.(jpg|jpeg|png|webp)/i)?.[1] || 'jpg';
        const filename = `${hash}.${ext}`;
        const filepath = path.join(thumbnailsDir, filename);

        // Prefer a matching Referer for stricter CDNs (Instagram in particular).
        let referer = 'https://www.bilibili.com/';
        try {
            const host = new URL(thumbnailUrl).hostname.toLowerCase();
            if (host.includes('instagram') || host.includes('cdninstagram.com') || host.includes('fbcdn.net')) {
                referer = 'https://www.instagram.com/';
            } else if (host.includes('youtube') || host.includes('ytimg.com')) {
                referer = 'https://www.youtube.com/';
            } else if (host.includes('tiktok')) {
                referer = 'https://www.tiktok.com/';
            } else if (host.includes('twitter') || host.includes('twimg') || host.includes('x.com')) {
                referer = 'https://x.com/';
            } else if (host.includes('facebook') || host.includes('fbcdn')) {
                referer = 'https://www.facebook.com/';
            }
        } catch {
            // keep default
        }

        // Check if already downloaded
        if (fs.existsSync(filepath)) {
            logger.info(`Thumbnail already cached: ${filename}`);
            return `/api/thumbnail/${filename}`;
        }

        // Enhanced headers for CDN compatibility
        const headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
            'Accept': 'image/webp,image/apng,image/*,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
            'Accept-Encoding': 'gzip, deflate',
            'Cache-Control': 'no-cache',
            'Pragma': 'no-cache',
            'Referer': referer
        };

        let lastError = null;

        // Retry logic
        for (let attempt = 1; attempt <= retries; attempt++) {
            try {
                logger.info(`Attempting to download thumbnail (attempt ${attempt}/${retries}): ${thumbnailUrl.substring(0, 80)}...`);

                const response = await fetch(thumbnailUrl, {
                    timeout: 20000, // Increased from 10s to 20s
                    headers: headers
                });

                if (!response.ok) {
                    throw new Error(`HTTP ${response.status} - ${response.statusText}`);
                }

                const buffer = await response.buffer();

                if (!buffer || buffer.length === 0) {
                    throw new Error('Empty response buffer');
                }

                logger.info(`Downloaded thumbnail (${buffer.length} bytes): ${filename}`);
                fs.writeFileSync(filepath, buffer);

                // Set cleanup timer (delete after 1 hour)
                setTimeout(() => {
                    try {
                        if (fs.existsSync(filepath)) {
                            fs.unlinkSync(filepath);
                            logger.info(`Cleaned up thumbnail: ${filename}`);
                        }
                    } catch (err) {
                        // Ignore cleanup errors
                    }
                }, 3600000);

                logger.info(`Thumbnail saved locally: /api/thumbnail/${filename}`);
                return `/api/thumbnail/${filename}`;

            } catch (error) {
                lastError = error;
                logger.warn(`Thumbnail download attempt ${attempt} failed: ${error.message}`);

                if (attempt < retries) {
                    // Wait before retrying (exponential backoff)
                    const waitTime = Math.pow(2, attempt - 1) * 1000;
                    logger.info(`Waiting ${waitTime}ms before retry...`);
                    await new Promise(resolve => setTimeout(resolve, waitTime));
                }
            }
        }

        // All retries failed
        throw lastError || new Error('Unknown error downloading thumbnail');

    } catch (error) {
        logger.warn(`Failed to download thumbnail after all retries: ${error.message}`);
        return null;
    }
}

// Helper function to detect platform
function detectPlatform(url) {
    const hostname = new URL(url).hostname.toLowerCase();
    // Original platforms
    if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) return 'YouTube';
    if (hostname.includes('instagram.com')) return 'Instagram';
    if (hostname.includes('facebook.com') || hostname.includes('fb.watch')) return 'Facebook';
    if (hostname.includes('tiktok.com')) return 'TikTok';
    if (hostname.includes('linkedin.com')) return 'LinkedIn';
    if (hostname.includes('reddit.com')) return 'Reddit';
    if (hostname.includes('twitter.com') || hostname.includes('x.com')) return 'Twitter/X';

    // Chinese platforms
    if (hostname.includes('bilibili.com') || hostname.includes('b23.tv')) return 'Bilibili';

    // Other platforms
    if (hostname.includes('dailymotion.com') || hostname.includes('dai.ly')) return 'Dailymotion';
    if (hostname.includes('twitch.tv')) return 'Twitch';

    return 'Unknown';
}

// Enhanced format extraction
function extractFormats(formats) {
    if (!formats || formats.length === 0) {
        return [
            { quality: 'HD Video', format: 'MP4', size: '', format_id: 'best' },
            { quality: 'Audio Only', format: 'M4A', size: '', format_id: 'bestaudio' }
        ];
    }

    const videoFormats = formats.filter(f =>
        f.vcodec !== 'none' && f.height
    );

    const audioFormats = formats.filter(f =>
        f.vcodec === 'none' && f.acodec !== 'none'
    );

    const result = [];

    // HD Video (720p or higher, prefer highest available)
    const hdFormat = videoFormats
        .filter(f => f.height >= 720)
        .sort((a, b) => b.height - a.height)[0] ||
        videoFormats.sort((a, b) => b.height - a.height)[0];

    if (hdFormat) {
        result.push({
            quality: 'HD Video',
            format: (hdFormat.ext || 'MP4').toUpperCase(),
            format_id: hdFormat.format_id,
            height: hdFormat.height
        });
    } else {
        // Fallback if no height info
        result.push({
            quality: 'HD Video',
            format: 'MP4',
            size: '',
            format_id: 'best'
        });
    }

    // Audio Only (best audio quality)
    if (audioFormats.length > 0) {
        const bestAudio = audioFormats.reduce((prev, curr) =>
            (curr.abr || 0) > (prev.abr || 0) ? curr : prev
        );
        result.push({
            quality: 'Audio Only',
            format: (bestAudio.ext || 'M4A').toUpperCase(),
            format_id: bestAudio.format_id
        });
    } else {
        result.push({
            quality: 'Audio Only',
            format: 'M4A',
            size: '',
            format_id: 'bestaudio'
        });
    }

    return result;
}

// Enhanced file size formatting
function formatFileSize(bytes) {
    if (!bytes || bytes <= 0) return '';
    bytes = parseInt(bytes, 10);
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    if (bytes === 0) return '0 Bytes';
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    const formatted = (bytes / Math.pow(1024, i)).toFixed(1);
    return `${formatted} ${sizes[i]}`;
}

function isFileSizeLimitError(message) {
    const text = String(message || '').toLowerCase();
    return (
        text.includes('maximum file size') ||
        text.includes('max-filesize') ||
        text.includes('max filesize') ||
        text.includes('file size exceeds') ||
        text.includes('file is too large') ||
        text.includes('file too large')
    );
}

async function validateVideoFile(filePath, minBytes = 50 * 1024) {
    try {
        const stats = fs.statSync(filePath);
        if (stats.size < minBytes) {
            return { ok: false, reason: `too small (${stats.size} bytes)` };
        }
        const { stdout } = await execAsync(
            `ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 '${filePath}'`,
            { timeout: 20000 }
        );
        if (!stdout || !stdout.trim()) {
            return { ok: false, reason: 'no video stream detected' };
        }
        return { ok: true, size: stats.size };
    } catch (error) {
        return { ok: false, reason: error.message || 'validation failed' };
    }
}

async function refreshTikTokDirectUrl(url) {
    const fetch = require('node-fetch');
    const userAgents = [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
    ];

    const patterns = [
        /"downloadAddr":"([^"]+)"/,
        /"playAddr":"([^"]+)"/,
        /property="og:video"\s+content="([^"]+)"/i,
        /(https:\/\/[^"\s]*tiktokcdn[^"\s]*\.mp4[^"\s]*)/
    ];

    for (const ua of userAgents) {
        try {
            const response = await fetch(url, {
                headers: {
                    'User-Agent': ua,
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'Referer': 'https://www.tiktok.com/'
                },
                timeout: 15000
            });
            if (!response.ok) continue;
            const html = await response.text();
            for (const pattern of patterns) {
                const match = html.match(pattern);
                if (match && match[1]) {
                    return match[1].replace(/\\u002F/g, '/');
                }
            }
        } catch {
            continue;
        }
    }

    return null;
}

// API Routes

// Get download limit status for client synchronization
app.get('/api/download-limit/status', (req, res) => {
    try {
        // Access the rate limiter's store to get remaining requests
        // express-rate-limit stores data in memory by default
        const clientKey = req.ip; // Same key used by downloadLimiter

        // Since we can't directly access the internal store, we'll return the limit info
        // The client will track based on 429 responses from actual download attempts
        res.json({
            maxDownloads: 20,
            windowMs: 3600000, // 1 hour in ms
            // Note: Actual remaining count is tracked server-side per IP
            // Client should handle 429 responses to show accurate remaining count
            message: 'Rate limit enforced server-side by IP address'
        });
    } catch (error) {
        logger.error('Download limit status error:', error);
        res.status(500).json({ error: 'Failed to get download limit status' });
    }
});

// Enhanced health check
app.get('/api/health', async (req, res) => {
    try {
        const ytDlpStatus = await checkYtDlp();
        const diskSpace = process.platform === 'linux' ?
            (await execAsync('df -h ' + downloadsDir)).stdout : 'N/A';
        
        res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.set('Pragma', 'no-cache');
        res.set('Expires', '0');
        
        res.json({
            status: 'OK',
            message: 'Video Downloader API is running',
            timestamp: new Date().toISOString(),
            yt_dlp: ytDlpStatus,
            instagram_cookies_configured: Boolean(getInstagramCookiesFilePath()),
            node_version: process.version,
            downloads_dir: downloadsDir,
            disk_info: diskSpace
        });
    } catch (error) {
        logger.error('Health check error:', error);
        res.status(500).json({ status: 'ERROR', error: error.message });
    }
});

// Setup check with details
app.get('/api/check-setup', async (req, res) => {
    try {
        const ytDlpStatus = await checkYtDlp();
        const pythonCheck = await execAsync('python3 --version').catch(() => ({ stdout: 'Not found' }));

        res.json({
            yt_dlp: ytDlpStatus,
            python: pythonCheck.stdout.trim(),
            downloads_dir_writable: fs.accessSync(downloadsDir, fs.constants.W_OK),
            message: ytDlpStatus.installed ? 'Setup complete' : 'yt-dlp or Python not installed',
            install_command: 'pip install --upgrade yt-dlp'
        });
    } catch (error) {
        logger.error('Setup check error:', error);
        res.status(500).json({ error: 'Failed to check setup', details: error.message });
    }
});

// WhatsApp Setup Routes
app.get('/whatsapp-setup', async (req, res) => {
    const qrCode = whatsappService.getQRCode();
    const status = whatsappService.getStatus();

    // If not initializing and no QR, start initialization
    if (!qrCode && !status.ready && !whatsappService.client) {
        whatsappService.initialize().catch(err => {
            logger.error('WhatsApp initialization error:', err);
        });
    }

    if (!qrCode) {
        res.send(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>WhatsApp Setup - SaveVideosPK</title>
                <meta name="viewport" content="width=device-width, initial-scale=1">
                <meta http-equiv="refresh" content="3">
                <style>
                    body {
                        font-family: Arial, sans-serif;
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        min-height: 100vh;
                        margin: 0;
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        color: white;
                        text-align: center;
                    }
                    .loader {
                        border: 5px solid #f3f3f3;
                        border-top: 5px solid #25D366;
                        border-radius: 50%;
                        width: 50px;
                        height: 50px;
                        animation: spin 1s linear infinite;
                        margin: 20px auto;
                    }
                    @keyframes spin {
                        0% { transform: rotate(0deg); }
                        100% { transform: rotate(360deg); }
                    }
                </style>
            </head>
            <body>
                <h1>🔄 Initializing WhatsApp...</h1>
                <div class="loader"></div>
                <p>Waiting for QR code... This page will refresh automatically.</p>
            </body>
            </html>
        `);
        return;
    }

    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>WhatsApp QR Code - SaveVideosPK</title>
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <style>
                body {
                    font-family: Arial, sans-serif;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    min-height: 100vh;
                    margin: 0;
                    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                    color: white;
                }
                .container {
                    background: white;
                    padding: 40px;
                    border-radius: 20px;
                    box-shadow: 0 20px 60px rgba(0,0,0,0.3);
                    text-align: center;
                    max-width: 500px;
                }
                h1 {
                    color: #333;
                    margin-top: 0;
                }
                .qr-code {
                    margin: 30px 0;
                    padding: 20px;
                    background: white;
                    border-radius: 10px;
                    display: inline-block;
                }
                .qr-code img {
                    max-width: 100%;
                    height: auto;
                }
                .instructions {
                    color: #666;
                    text-align: left;
                    margin-top: 20px;
                }
                .instructions ol {
                    padding-left: 20px;
                }
                .instructions li {
                    margin: 10px 0;
                }
                .badge {
                    background: #25D366;
                    color: white;
                    padding: 5px 15px;
                    border-radius: 20px;
                    font-size: 14px;
                    display: inline-block;
                    margin-bottom: 20px;
                }
                .success {
                    background: #4CAF50;
                    color: white;
                    padding: 20px;
                    border-radius: 10px;
                    margin: 20px;
                }
            </style>
        </head>
        <body>
            <div class="container" id="content">
                <div class="badge">🤖 SaveVideosPK Monitor</div>
                <h1>📱 Scan QR Code</h1>
                <div class="qr-code">
                    <img src="${qrCode}" alt="WhatsApp QR Code">
                </div>
                <div class="instructions">
                    <strong>How to scan:</strong>
                    <ol>
                        <li>Open <strong>WhatsApp</strong> on your phone</li>
                        <li>Go to <strong>Settings</strong> > <strong>Linked Devices</strong></li>
                        <li>Tap <strong>"Link a Device"</strong></li>
                        <li>Scan this QR code</li>
                    </ol>
                    <p style="color: #999; font-size: 12px; margin-top: 20px;">
                        This page will update automatically after successful authentication.
                    </p>
                </div>
            </div>
            <script>
                // Auto-refresh every 3 seconds to check if authenticated
                setInterval(() => {
                    fetch('/api/whatsapp/status')
                        .then(r => r.json())
                        .then(data => {
                            if (data.ready) {
                                document.getElementById('content').innerHTML = \`
                                    <div class="success">
                                        <h1>✅ Connected!</h1>
                                        <p>WhatsApp is now linked to your monitoring system.</p>
                                        <p>You can close this window now.</p>
                                    </div>
                                \`;
                            } else if (!data.hasQR) {
                                location.reload();
                            }
                        })
                        .catch(() => {});
                }, 3000);
            </script>
        </body>
        </html>
    `);
});

app.get('/api/whatsapp/status', (req, res) => {
    res.json(whatsappService.getStatus());
});

// Admin: Update Instagram cookies (manual upload)
app.post('/api/admin/instagram-cookies', (req, res) => {
    try {
        const adminToken = (process.env.ADMIN_TOKEN || '').trim();
        if (!adminToken) {
            return res.status(503).json({ error: 'ADMIN_TOKEN not configured' });
        }

        const headerToken = req.get('x-admin-token') || req.get('authorization') || '';
        const token = headerToken.replace(/^Bearer\s+/i, '').trim();
        if (token !== adminToken) {
            return res.status(403).json({ error: 'Forbidden' });
        }

        const { cookies_text, cookies_b64 } = req.body || {};
        let content = '';
        if (typeof cookies_text === 'string' && cookies_text.trim()) {
            content = cookies_text;
        } else if (typeof cookies_b64 === 'string' && cookies_b64.trim()) {
            content = Buffer.from(cookies_b64, 'base64').toString('utf8');
        } else {
            return res.status(400).json({ error: 'Provide cookies_text or cookies_b64' });
        }

        const targetPath = getInstagramCookiesTargetPath();
        fs.writeFileSync(targetPath, content, 'utf8');
        try { fs.chmodSync(targetPath, 0o600); } catch {}

        const hasSessionId = /sessionid/i.test(content);
        res.json({
            success: true,
            path: targetPath,
            has_sessionid: hasSessionId
        });
    } catch (error) {
        logger.error('Failed to update Instagram cookies:', error);
        res.status(500).json({ error: 'Failed to update Instagram cookies' });
    }
});

// Get video information with validation
app.post('/api/video/info', async (req, res) => {
    let cleanUrl = '';
    let platform = 'Unknown';
    const userAgent = req.get('user-agent');
    const clientIp = req.ip;

    try {
        const { url } = req.body;

        if (!url || typeof url !== 'string' || url.trim().length === 0) {
            return res.status(400).json({ error: 'Valid URL is required' });
        }

        cleanUrl = url.trim();

        // Strip Bilibili title from share URLs (format: 【title】 URL)
        if (cleanUrl.includes('bilibili.com') || cleanUrl.includes('b23.tv')) {
            const urlMatch = cleanUrl.match(/(https?:\/\/[^\s]+)/);
            if (urlMatch) {
                cleanUrl = urlMatch[1];
            }
        }

        // Remove extra whitespace after stripping
        cleanUrl = cleanUrl.replace(/\s+/g, '');

        // Detect platform early for Discord notification
        try {
            platform = detectPlatform(cleanUrl);
        } catch (e) {
            platform = 'Unknown';
        }

        const validation = validateUrl(cleanUrl);
        if (!validation.valid) {
            return res.status(400).json({ error: validation.error });
        }

        if (cleanUrl.includes('instagram.com')) {
            const rate = checkInstagramRateLimit(req.ip);
            if (!rate.allowed) {
                const retrySeconds = Math.ceil((rate.retryAfterMs || 0) / 1000);
                res.set('Retry-After', String(retrySeconds));
                return res.status(429).json({
                    error: 'Instagram rate limit reached. Please try again later.',
                    retry_after_seconds: retrySeconds
                });
            }
        }

        // Check yt-dlp
        const ytDlpStatus = await checkYtDlp();
        if (!ytDlpStatus.installed) {
            return res.status(500).json({
                error: 'yt-dlp is not installed',
                install: 'pip install --upgrade yt-dlp',
                version: ytDlpStatus.version
            });
        }

        const videoInfo = await getVideoInfo(cleanUrl);
        res.json(videoInfo);

    } catch (error) {
        logger.error('Video info error:', error);

        // Send Discord notification for failed fetch (skip for internal monitors)
        const skipDiscord = (
            req.get('x-skip-discord') === '1' ||
            req.get('x-skip-discord') === 'true' ||
            req.query.skip_discord === '1' ||
            req.query.skip_discord === 'true'
        );

        if (skipDiscord) {
            logger.info('Skipping Discord notification (internal request)');
        } else {
            sendDiscordNotification({
                url: cleanUrl || 'Unknown URL',
                platform: platform,
                error: error.message || 'Unknown error'
            }).catch(discordErr => {
                logger.error('Discord notification failed:', discordErr.message);
            });
        }

        res.status(500).json({
            error: error.message
        });
    }
});

// Helper function to sanitize filename
function sanitizeFilename(filename) {
    let sanitized = filename
        .replace(/[<>:"/\\|?*\x00-\x1F#]/g, '') // Remove invalid characters including #
        .replace(/\s+/g, '_') // Replace spaces with underscores
        .replace(/\.+/g, '.') // Replace multiple dots with single dot
        .replace(/_+/g, '_') // Replace multiple underscores with single underscore
        .replace(/^_|_$/g, ''); // Remove leading/trailing underscores

    // Calculate byte length for UTF-8 (important for Urdu/Arabic text)
    const encoder = new TextEncoder();
    let bytes = encoder.encode(sanitized);

    // Linux filesystem limit is 255 bytes, but we need to be more conservative
    // to account for full path length. Keep max 150 bytes for filename.
    if (bytes.length > 150) {
        // Truncate character by character until we're under 150 bytes
        while (bytes.length > 150 && sanitized.length > 0) {
            sanitized = sanitized.substring(0, sanitized.length - 1);
            bytes = encoder.encode(sanitized);
        }
    }

    return sanitized || 'video'; // Fallback if sanitization results in empty string
}

// Download progress endpoint
// - If client requests SSE (Accept: text/event-stream), stream progress updates.
// - Otherwise return JSON for polling clients (Android app).
app.get('/api/video/progress/:downloadId', (req, res) => {
    const { downloadId } = req.params;
    const accept = (req.headers.accept || '').toLowerCase();
    const wantsSse = accept.includes('text/event-stream');

    const download = getOrCreateDownload(downloadId);
    if (!wantsSse) {
        const progress = Math.max(0, Math.min((download.progress || 0) / 100, 1));
        return res.json({
            progress,
            status: download.status || 'unknown',
            downloadId,
            filename: download.filename || undefined,
            error: download.error || undefined
        });
    }

    // Set headers for SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // Send initial connection message
    res.write(`data: ${JSON.stringify({ progress: 0, status: 'connected' })}\n\n`);

    download.clients = download.clients || new Set();
    download.clients.add(res);

    // Send current progress
    res.write(`data: ${JSON.stringify({ progress: download.progress, status: download.status })}\n\n`);

    // Clean up on client disconnect
    req.on('close', () => {
        if (download.clients) {
            download.clients.delete(res);
        }
    });
});

// Helper function to broadcast progress to all connected clients
function broadcastProgress(downloadId, progress, status) {
    const download = getOrCreateDownload(downloadId);
    if (download) {
        download.progress = progress;
        download.status = status;
        download.clients.forEach(client => {
            try {
                client.write(`data: ${JSON.stringify({ progress, status })}\n\n`);
            } catch (err) {
                // Client disconnected, remove it
                download.clients.delete(client);
            }
        });
    }
}

// Helper function to execute yt-dlp with real-time progress tracking
function executeYtDlpWithProgress(command, downloadId) {
    return new Promise((resolve, reject) => {
        // Initialize progress tracking (preserve metadata/clients if already created)
        const existing = getOrCreateDownload(downloadId);
        existing.progress = 0;
        existing.status = 'downloading';

        // Parse command string into executable and args
        const args = command.split(' ').filter(arg => arg.trim() !== '');
        const executable = args.shift();

        const process = spawn(executable, args, { shell: true });
        existing.process = process;
        let stdout = '';
        let stderr = '';

        process.stdout.on('data', (data) => {
            stdout += data.toString();
            const output = data.toString();

            // Parse yt-dlp progress: [download]  45.2% of 10.50MiB at  1.23MiB/s ETA 00:05
            const progressMatch = output.match(/\[download\]\s+(\d+\.?\d*)%/);
            if (progressMatch) {
                const progress = Math.min(parseFloat(progressMatch[1]), 100);
                broadcastProgress(downloadId, progress, 'downloading');
            }

            // Detect post-processing
            if (output.includes('[Merger]') || output.includes('Merging formats')) {
                broadcastProgress(downloadId, 95, 'merging');
            }
        });

        process.stderr.on('data', (data) => {
            stderr += data.toString();
            const output = data.toString();

            // yt-dlp outputs progress to stderr
            const progressMatch = output.match(/\[download\]\s+(\d+\.?\d*)%/);
            if (progressMatch) {
                const progress = Math.min(parseFloat(progressMatch[1]), 100);
                broadcastProgress(downloadId, progress, 'downloading');
            }
        });

        process.on('close', (code) => {
            const entry = getOrCreateDownload(downloadId);
            entry.process = null;
            if (code === 0) {
                // yt-dlp has finished, but follow-up work (rename/transcode)
                // may still be running. Avoid signaling "completed" too early.
                broadcastProgress(downloadId, 99, 'merging');
                resolve({ stdout, stderr });
            } else {
                entry.status = 'error';
                entry.error = stderr || `Process exited with code ${code}`;
                reject(new Error(`Process exited with code ${code}: ${stderr}`));
            }
        });

        process.on('error', (err) => {
            const entry = getOrCreateDownload(downloadId);
            entry.status = 'error';
            entry.error = err.message;
            reject(err);
        });
    });
}

function makeUniqueFilename(baseName) {
    const ext = path.extname(baseName);
    const stem = path.basename(baseName, ext);
    let candidate = baseName;
    let counter = 1;
    while (fs.existsSync(path.join(downloadsDir, candidate))) {
        candidate = `${stem}_${counter}${ext}`;
        counter += 1;
    }
    return candidate;
}

function buildYtDlpCommand({ cleanUrl, formatId, quality, downloadId, authArgs }) {
    const isBilibili = cleanUrl.includes('bilibili.com') || cleanUrl.includes('b23.tv');
    const isInstagram = cleanUrl.includes('instagram.com');
    const ytdlpPrefix = `yt-dlp --force-ipv4 --impersonate chrome --max-filesize ${MAX_DOWNLOAD_SIZE_MB}M`;
    const ytdlpBase = authArgs ? `${ytdlpPrefix} ${authArgs}` : ytdlpPrefix;
    const outputTemplate = `"${downloadsDir}/${downloadId}.%(ext)s"`;
    const isAudio = quality === 'Audio Only' || formatId === 'audio';
    if (isAudio) {
        return `${ytdlpBase} -f "bestaudio" --extract-audio --audio-format mp3 --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o ${outputTemplate} "${cleanUrl}"`;
    }

    const mergeToMp4 = '--merge-output-format mp4';

    // If caller explicitly requested a format, respect it (but treat "best" as yt-dlp's generic best selector).
    // Some platforms (e.g. LinkedIn) do not support "best+bestaudio", so keep "best" as-is.
    if (formatId) {
        if (formatId === 'best') {
            return `${ytdlpBase} -f "best" ${mergeToMp4} --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o ${outputTemplate} "${cleanUrl}"`;
        }
        return `${ytdlpBase} -f "${formatId}+bestaudio/best" ${mergeToMp4} --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o ${outputTemplate} "${cleanUrl}"`;
    }

    if (quality && typeof quality === 'string' && quality.endsWith('p')) {
        const height = parseInt(quality.replace('p', ''), 10);
        if (height > 0 && height <= 2160) {
if (isBilibili) {
        return `${ytdlpBase} -f "bestvideo+bestaudio/best" ${mergeToMp4} --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o ${outputTemplate} "${cleanUrl}"`;
    }
    if (isInstagram) {
        return `${ytdlpBase} -f "b" ${mergeToMp4} --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o ${outputTemplate} "${cleanUrl}"`;
    }
            if (isInstagram) {
                return `${ytdlpBase} -f "b" ${mergeToMp4} --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o ${outputTemplate} "${cleanUrl}"`;
            }
            return `${ytdlpBase} -f "bestvideo[height=${height}][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=${height}]+bestaudio/bestvideo[height<=${height}][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=${height}]+bestaudio/best[height<=${height}]" ${mergeToMp4} --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o ${outputTemplate} "${cleanUrl}"`;
        }
    }

    if (isBilibili) {
        return `${ytdlpBase} -f "bestvideo+bestaudio/best" ${mergeToMp4} --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o ${outputTemplate} "${cleanUrl}"`;
    }

    // Instagram: use best format (handles pre-merged formats)
    if (isInstagram) {
        return `${ytdlpBase} -f "b" ${mergeToMp4} --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o ${outputTemplate} "${cleanUrl}"`;
    }

    // Default: 720p-ish H.264 + AAC for better compatibility (all other platforms)
    return `${ytdlpBase} -f "bestvideo[height=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=720]+bestaudio/bestvideo[height<=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=720]+bestaudio/best[height<=720]" ${mergeToMp4} --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o ${outputTemplate} "${cleanUrl}"`;
}

async function startAsyncYtDlpDownload({ downloadId, cleanUrl, formatId, quality, authArgs, finalFilename, platform }) {
    const entry = getOrCreateDownload(downloadId);
    entry.status = 'queued';
    entry.progress = 0;
    entry.filename = finalFilename;
    entry.error = null;

    const isAudio = quality === 'Audio Only' || formatId === 'audio';
    const expectedExt = isAudio ? '.mp3' : '.mp4';

    try {
        const command = buildYtDlpCommand({ cleanUrl, formatId, quality, downloadId, authArgs });
        logger.info(`[DEBUG] Built yt-dlp command for ${cleanUrl}: ${command.substring(0, 150)}...`);
        await executeYtDlpWithProgress(command, downloadId);

        const downloadedPath = path.join(downloadsDir, `${downloadId}${expectedExt}`);
        let sourcePath = downloadedPath;
        if (!fs.existsSync(sourcePath)) {
            const files = fs.readdirSync(downloadsDir).filter(f =>
                f.startsWith(downloadId) &&
                !f.endsWith('.part') &&
                !f.endsWith('.tmp') &&
                !f.endsWith('.ytdl')
            );
            if (!files.length) throw new Error('Downloaded file not found after yt-dlp completion');
            sourcePath = path.join(downloadsDir, files[0]);
        }

const finalPath = path.join(downloadsDir, finalFilename);
        fs.renameSync(sourcePath, finalPath);

        // VP9 detection and transcoding for WhatsApp compatibility (MANDATORY for Instagram to ensure Baseline profile)
        const isInstagramYtDlp = platform === 'Instagram' || detectPlatform(cleanUrl) === 'Instagram';
        if (isInstagramYtDlp && formatId !== 'audio' && finalFilename.endsWith('.mp4')) {
            let probeError = null;
            let videoCodec = null;
            try {
                const { stdout: probeOutput } = await execAsync(`ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 '${finalPath}'`, { timeout: 30000 });
                videoCodec = probeOutput.trim().toLowerCase();
                logger.info(`Instagram video detected codec: ${videoCodec}`);
            } catch (probeErr) {
                probeError = probeErr;
                logger.warn(`Failed to probe codec for Instagram: ${probeErr.message}`);
            }

            // For Instagram, ALWAYS transcode to ensure Baseline profile (H.264) for WhatsApp compatibility
            // even if we can't probe the codec, transcode to be safe
            const shouldTranscode = videoCodec === 'vp9' || probeError !== null || videoCodec === 'av1' || videoCodec === 'h265' || videoCodec === 'hevc';
            if (shouldTranscode) {
                if (videoCodec === 'vp9') {
                    logger.info('Detected VP9 codec in Instagram yt-dlp download - transcoding to H.264 Baseline for WhatsApp');
                } else if (probeError) {
                    logger.info('Could not detect codec in Instagram download - transcoding to H.264 Baseline to ensure compatibility');
                } else {
                    logger.info(`Transcoding Instagram ${videoCodec} to H.264 Baseline for WhatsApp compatibility`);
                }

                const h264File = path.join(downloadsDir, `${downloadId}_h264.mp4`);
                const transcodingMarker = `${finalPath}.transcoding`;

                try {
                    // Create transcoding marker to prevent file from being served during transcoding
                    fs.writeFileSync(transcodingMarker, Date.now().toString());

                    // Transcode to H.264 Baseline with WhatsApp-compatible settings (CRF 30, 128k audio, 30fps, movflags)
                    const transcodeCmd = `ffmpeg -i '${finalPath}' -c:v libx264 -profile:v baseline -level 3.1 -crf 30 -preset faster -maxrate 1200k -bufsize 2400k -r 30 -vf "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2" -c:a aac -b:a 128k -profile:a aac_low -movflags +faststart -y '${h264File}'`;
                    logger.info('Starting Instagram H.264 Baseline transcoding...');
                    await execAsync(transcodeCmd, { timeout: 900000 }); // 15 minutes

                    // Verify transcoded file exists and has content
                    if (!fs.existsSync(h264File) || fs.statSync(h264File).size === 0) {
                        throw new Error('Transcoded file is empty or missing');
                    }

                    // Replace with transcoded version
                    fs.unlinkSync(finalPath);
                    fs.renameSync(h264File, finalPath);
                    alreadyTranscodedToH264 = true;
                    logger.info('Instagram VP9→H.264 Baseline transcoding completed successfully');

                    // Remove transcoding marker - file is now safe to serve
                    try { fs.unlinkSync(transcodingMarker); } catch {}
                } catch (transcodeErr) {
                    logger.error(`CRITICAL: Instagram H.264 transcoding FAILED: ${transcodeErr.message}`);
                    try { if (fs.existsSync(h264File)) fs.unlinkSync(h264File); } catch {}
                    try { if (fs.existsSync(transcodingMarker)) fs.unlinkSync(transcodingMarker); } catch {}
                    // For Instagram, we MUST ensure Baseline profile, so fail here rather than serving wrong codec
                    throw new Error(`Failed to transcode Instagram video to WhatsApp-compatible format: ${transcodeErr.message}`);
                }
            }
        }

        const fileStats = fs.statSync(finalPath);
        if (fileStats.size === 0) {
            fs.unlinkSync(finalPath);
            throw new Error('Downloaded empty file');
        }
        if (fileStats.size > MAX_DOWNLOAD_SIZE_BYTES) {
            fs.unlinkSync(finalPath);
            throw new Error(`File size exceeds ${MAX_DOWNLOAD_SIZE_MB}MB limit`);
        }

        // CRITICAL: Wait to ensure file is fully written to disk
        await new Promise(resolve => setTimeout(resolve, 500));

        // Verify final codec for Instagram to catch any remaining VP9 files
        if (isInstagramYtDlp && formatId !== 'audio') {
            try {
                const { stdout: finalProbe } = await execAsync(`ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,profile -of default=noprint_wrappers=1:nokey=1 '${finalPath}'`, { timeout: 30000 });
                const finalInfo = finalProbe.trim();
                logger.info(`Instagram final codec check: ${finalInfo}`);
                if (finalInfo.includes('vp9')) {
                    logger.error(`CRITICAL: Final file still VP9! File: ${finalPath}`);
                    throw new Error('CRITICAL: Final file is still VP9 - transcoding failed');
                }
            } catch (finalProbeErr) {
                if (finalProbeErr.message.includes('CRITICAL')) throw finalProbeErr;
                logger.warn(`Final codec check error: ${finalProbeErr.message}`);
            }
        }

        await checkAndAlertIfNoAudio({
            url: cleanUrl,
            platform,
            filename: finalFilename,
            downloadId,
            filePath: finalPath,
            quality,
            formatId
        });

        entry.status = 'completed';
        entry.progress = 100;
        entry.filename = finalFilename;
        entry.error = null;
        broadcastProgress(downloadId, 100, 'completed');

        stats.trackDownload(platform.toLowerCase(), fileStats.size).catch(err => {
            logger.warn('Failed to track stats:', err.message);
        });

        const cleanupTime = Date.now() + 3600000; // 1 hour
        const cleanupMarker = `${finalPath}.cleanup_${downloadId}`;
        fs.writeFileSync(cleanupMarker, cleanupTime.toString());

        setTimeout(() => {
            try {
                if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
                if (fs.existsSync(cleanupMarker)) fs.unlinkSync(cleanupMarker);
                logger.info(`Auto-cleanup completed: ${finalFilename}`);
            } catch (cleanupError) {
                logger.error('Cleanup error:', cleanupError);
            }
        }, 3600000);

    } catch (error) {
        logger.error(`Async download error for ${downloadId}:`, error);
        entry.status = 'error';
        if (isFileSizeLimitError(error.message)) {
            entry.error = `File is too large. Maximum allowed size is ${MAX_DOWNLOAD_SIZE_MB}MB.`;
        } else {
            entry.error = error.message || 'Download failed';
        }

        try {
            const partials = fs.readdirSync(downloadsDir).filter(f =>
                f.includes(downloadId) && (f.endsWith('.part') || f.endsWith('.tmp') || f.endsWith('.ytdl'))
            );
            partials.forEach(file => {
                try { fs.unlinkSync(path.join(downloadsDir, file)); } catch { }
            });
        } catch { }
    }
}

// Download video with enhanced validation and security
app.post('/api/video/download', async (req, res) => {
    let downloadId;
    let alreadyTranscodedToH264 = false;  // Track if VP9→H.264 transcode was done to prevent double compression
    try {
        const { url, format_id, quality, direct_url, media_kind, media_ext, media_index } = req.body;
        const asyncRequested = req.body?.async === true || req.body?.async === 'true' || req.query?.async === '1';

        if (!url || typeof url !== 'string' || url.trim().length === 0) {
            return res.status(400).json({ error: 'Valid URL is required' });
        }

        let cleanUrl = url.trim();

        // Strip Bilibili title from share URLs (format: 【title】 URL)
        if (cleanUrl.includes('bilibili.com') || cleanUrl.includes('b23.tv')) {
            const urlMatch = cleanUrl.match(/(https?:\/\/[^\s]+)/);
            if (urlMatch) {
                cleanUrl = urlMatch[1];
            }
        }

        // Remove extra whitespace after stripping
        cleanUrl = cleanUrl.replace(/\s+/g, '');

        const validation = validateUrl(cleanUrl);
        if (!validation.valid) {
            return res.status(400).json({ error: validation.error });
        }

        if (cleanUrl.includes('instagram.com')) {
            const rate = checkInstagramRateLimit(req.ip);
            if (!rate.allowed) {
                const retrySeconds = Math.ceil((rate.retryAfterMs || 0) / 1000);
                res.set('Retry-After', String(retrySeconds));
                return res.status(429).json({
                    error: 'Instagram rate limit reached. Please try again later.',
                    retry_after_seconds: retrySeconds
                });
            }
        }

        // Validate format_id
        if (format_id && (typeof format_id !== 'string' || format_id.length > 50 || !/^[a-zA-Z0-9._-]+$/.test(format_id))) {
            return res.status(400).json({ error: 'Invalid format ID' });
        }

        // Validate quality - allow alphanumeric, spaces, parentheses, and common separators
        if (quality && (typeof quality !== 'string' || quality.length > 100 || !/^[a-zA-Z0-9\s()._-]+$/.test(quality))) {
            return res.status(400).json({ error: 'Invalid quality parameter' });
        }

        // Validate direct_url if provided
        if (direct_url) {
            const directUrlValidation = validateUrl(direct_url);
            if (!directUrlValidation.valid) {
                return res.status(400).json({ error: 'Invalid direct URL' });
            }
        }

        // Validate optional media metadata for mixed Instagram posts/carousels
        if (media_kind && media_kind !== 'image' && media_kind !== 'video') {
            return res.status(400).json({ error: 'Invalid media type' });
        }

        if (media_ext && (typeof media_ext !== 'string' || !/^[a-zA-Z0-9]{1,5}$/.test(media_ext))) {
            return res.status(400).json({ error: 'Invalid media extension' });
        }

        let parsedMediaIndex = null;
        if (media_index !== undefined && media_index !== null && media_index !== '') {
            parsedMediaIndex = Number(media_index);
            if (!Number.isInteger(parsedMediaIndex) || parsedMediaIndex < 1 || parsedMediaIndex > 100) {
                return res.status(400).json({ error: 'Invalid media index' });
            }
        }

        const ytDlpStatus = await checkYtDlp();
        if (!ytDlpStatus.installed) {
            return res.status(500).json({ error: 'yt-dlp not available' });
        }

        // Get video title first
        const videoInfo = await getVideoInfo(cleanUrl);
        const sanitizedTitle = sanitizeFilename(videoInfo.title);

        // If no direct_url provided but formats have one (Instagram HTML scraping), use it automatically
        let effectiveDirectUrl = direct_url;
        if (!effectiveDirectUrl && videoInfo.formats && videoInfo.formats[0] && videoInfo.formats[0].direct_url) {
            logger.info('Auto-using direct_url from video info (HTML scraping method)');
            effectiveDirectUrl = videoInfo.formats[0].direct_url;
            // Unescape the URL if it has escaped slashes or backslashes (from JSON parsing)
            if (typeof effectiveDirectUrl === 'string') {
                effectiveDirectUrl = effectiveDirectUrl.replace(/\\\//g, '/').replace(/\\\\/g, '\\');
            }
        }

        // Also unescape direct_url if it was provided directly
        if (effectiveDirectUrl && typeof effectiveDirectUrl === 'string') {
            effectiveDirectUrl = effectiveDirectUrl.replace(/\\\//g, '/').replace(/\\\\/g, '\\');
        }

        const detectedPlatform = detectPlatform(cleanUrl);
        const isAudioRequest = quality === 'Audio Only' || format_id === 'audio';

        // Enforce SaveVideoz duration policy (Twitch <= 5 minutes, others <= 30 minutes)
        if (!isAudioRequest) {
            // Parse duration from videoInfo to get seconds
            const durationStr = videoInfo.duration;
            let durationSeconds = 0;

            if (durationStr && durationStr !== 'Unknown') {
                // Duration format: "H:MM:SS" or "M:SS"
                const parts = durationStr.split(':').map(p => parseInt(p));
                if (parts.length === 3) {
                    // H:MM:SS
                    durationSeconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
                } else if (parts.length === 2) {
                    // M:SS
                    durationSeconds = parts[0] * 60 + parts[1];
                } else if (parts.length === 1) {
                    // SS
                    durationSeconds = parts[0];
                }

                const maxSeconds = detectedPlatform === 'Twitch' ? 300 : 1800;
                if (durationSeconds > maxSeconds) {
                    logger.warn(`Video too long: ${durationSeconds}s (max: ${maxSeconds}s) for IP ${req.ip}`);
                    return res.status(400).json({
                        error: detectedPlatform === 'Twitch'
                            ? 'Twitch videos must be 5 minutes or less.'
                            : "Videos longer than 30 minutes aren't supported."
                    });
                }
            }
        }

        downloadId = uuidv4();

        // Async mode: return immediately and let clients poll /api/video/progress/:downloadId
        // (Fixes "stuck at 0%" UX while yt-dlp downloads on the server.)
        if (asyncRequested && !effectiveDirectUrl) {
            const finalExt = isAudioRequest ? '.mp3' : '.mp4';
            const finalFilename = makeUniqueFilename(`${sanitizedTitle}${finalExt}`);

            getOrCreateDownload(downloadId).filename = finalFilename;

            setImmediate(() => {
                startAsyncYtDlpDownload({
                    downloadId,
                    cleanUrl,
                    formatId: format_id,
                    quality,
                    authArgs: getYtDlpAuthArgs(cleanUrl),
                    finalFilename,
                    platform: detectedPlatform
                });
            });

            return res.json({
                success: true,
                downloadId,
                filename: finalFilename,
                title: videoInfo.title,
                thumbnail: videoInfo.thumbnail || null,
                size: null,
                size_bytes: null,
                downloadUrl: null,
                platform: detectedPlatform,
                expires: new Date(Date.now() + 3600000).toISOString()
            });
        }

        // If direct_url is provided (or auto-detected), download directly and apply watermark
        if (effectiveDirectUrl) {
            logger.info(`Downloading from direct URL (no watermark for speed)...`);

            const requestedMediaKind = String(media_kind || '').toLowerCase();
            const inferredDirectExt = getUrlFileExtension(effectiveDirectUrl);
            const normalizedDirectImageExt = normalizeImageExt(media_ext || inferredDirectExt);
            const treatAsImage = requestedMediaKind === 'image' || Boolean(normalizedDirectImageExt);

            if (treatAsImage) {
                const imageExt = normalizedDirectImageExt || 'jpg';
                const tempImageFile = path.join(downloadsDir, `${downloadId}_temp.${imageExt}`);
                const imageSlideSuffix = parsedMediaIndex ? `_slide_${parsedMediaIndex}` : '';

                try {
                    await execAsync(
                        `curl -L --max-filesize ${MAX_DOWNLOAD_SIZE_BYTES} -o '${tempImageFile}' '${effectiveDirectUrl}'`,
                        { timeout: 600000 }
                    );

                    if (!fs.existsSync(tempImageFile)) {
                        throw new Error('Downloaded image file not found');
                    }

                    const imageStats = fs.statSync(tempImageFile);
                    if (imageStats.size === 0) {
                        fs.unlinkSync(tempImageFile);
                        throw new Error('Downloaded empty image file');
                    }
                    if (imageStats.size > MAX_DOWNLOAD_SIZE_BYTES) {
                        fs.unlinkSync(tempImageFile);
                        throw new Error(`File size exceeds ${MAX_DOWNLOAD_SIZE_MB}MB limit`);
                    }

                    let finalImagePath = path.join(downloadsDir, `${sanitizedTitle}${imageSlideSuffix}.${imageExt}`);
                    let imageCounter = 1;
                    while (fs.existsSync(finalImagePath)) {
                        finalImagePath = path.join(downloadsDir, `${sanitizedTitle}${imageSlideSuffix}_${imageCounter}.${imageExt}`);
                        imageCounter += 1;
                    }

                    fs.renameSync(tempImageFile, finalImagePath);
                    const finalImageName = path.basename(finalImagePath);

                    res.json({
                        success: true,
                        downloadId,
                        filename: finalImageName,
                        size: formatFileSize(imageStats.size),
                        size_bytes: imageStats.size,
                        downloadUrl: `/api/download/${downloadId}/${encodeURIComponent(finalImageName)}`,
                        platform: detectedPlatform,
                        expires: new Date(Date.now() + 3600000).toISOString()
                    });

                    stats.trackDownload(detectedPlatform.toLowerCase(), imageStats.size).catch(err => {
                        logger.warn('Failed to track stats:', err.message);
                    });

                    setTimeout(() => {
                        try {
                            if (fs.existsSync(finalImagePath)) {
                                fs.unlinkSync(finalImagePath);
                            }
                        } catch (cleanupError) {
                            logger.error('Cleanup error:', cleanupError);
                        }
                    }, 3600000);

                    logger.info(`Direct image download successful: ${finalImageName} (${formatFileSize(imageStats.size)})`);
                    return;
                } catch (directImageErr) {
                    try {
                        if (fs.existsSync(tempImageFile)) fs.unlinkSync(tempImageFile);
                    } catch {}
                    throw new Error(`Direct image download failed: ${directImageErr.message}`);
                }
            }

            const tempFile = path.join(downloadsDir, `${downloadId}_temp.mp4`);
            let directDownloaded = false;

            try {
                const isBilibiliDirect = (() => {
                    if (videoInfo.platform === 'Bilibili' || detectPlatform(cleanUrl) === 'Bilibili') return true;
                    try {
                        const host = new URL(effectiveDirectUrl).hostname.toLowerCase();
                        return host.endsWith('akamaized.net') || host.includes('bilivideo.com') || host.includes('hdslb.com');
                    } catch {
                        return false;
                    }
                })();

                const isInstagramDirect = (() => {
                    if (videoInfo.platform === 'Instagram' || detectPlatform(cleanUrl) === 'Instagram') return true;
                    try {
                        const host = new URL(effectiveDirectUrl).hostname.toLowerCase();
                        return host.includes('instagram') || host.includes('cdninstagram.com') || host.includes('fbcdn.net');
                    } catch {
                        return false;
                    }
                })();

                const isTikTokDirect = (() => {
                    if (videoInfo.platform === 'TikTok' || detectPlatform(cleanUrl) === 'TikTok') return true;
                    try {
                        const host = new URL(effectiveDirectUrl).hostname.toLowerCase();
                        return host.includes('tiktok') || host.includes('tiktokcdn');
                    } catch {
                        return false;
                    }
                })();

                const curlHeaders = isBilibiliDirect
                    ? `-H 'Referer: https://www.bilibili.com/' -H 'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'`
                    : (isInstagramDirect
                        ? `-H 'Referer: https://www.instagram.com/' -H 'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'`
                        : (isTikTokDirect
                            ? `-H 'Referer: https://www.tiktok.com/' -H 'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' -H 'Accept: video/*' -H 'Range: bytes=0-'`
                            : ''));

                const backupUrls = (videoInfo.formats && videoInfo.formats[0] && Array.isArray(videoInfo.formats[0].backup_urls))
                    ? videoInfo.formats[0].backup_urls
                    : [];

                const urlCandidates = [effectiveDirectUrl, ...backupUrls].filter(Boolean);
                const uniqueCandidates = [...new Set(urlCandidates)];

                let lastError = null;
                let downloaded = false;
                for (const candidateUrl of uniqueCandidates) {
                    try {
                        // Download video from direct URL directly
                        // Use single quotes to prevent bash interpretation of special characters
                        await execAsync(`curl -L --retry 2 --retry-all-errors --max-filesize ${MAX_DOWNLOAD_SIZE_BYTES} ${curlHeaders} -o '${tempFile}' '${candidateUrl}'`, { timeout: 600000 }); // 10 minutes
                        const validation = await validateVideoFile(tempFile);
                        if (!validation.ok) {
                            lastError = new Error(`Direct URL invalid: ${validation.reason}`);
                            try { if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile); } catch {}
                            continue;
                        }
                        downloaded = true;
                        break;
                    } catch (e) {
                        lastError = e;
                        try { if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile); } catch {}
                    }
                }

                if (!downloaded && isTikTokDirect) {
                    const refreshed = await refreshTikTokDirectUrl(cleanUrl);
                    if (refreshed && refreshed !== effectiveDirectUrl) {
                        try {
                            await execAsync(`curl -L --retry 2 --retry-all-errors --max-filesize ${MAX_DOWNLOAD_SIZE_BYTES} ${curlHeaders} -o '${tempFile}' '${refreshed}'`, { timeout: 600000 });
                            const validation = await validateVideoFile(tempFile);
                            if (validation.ok) {
                                downloaded = true;
                            } else {
                                try { if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile); } catch {}
                            }
                        } catch (e) {
                            lastError = e;
                            try { if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile); } catch {}
                        }
                    }
                }

                if (!downloaded) {
                    const baseMsg = lastError?.message || 'unknown error';
                    if (isTikTokDirect) {
                        logger.warn(`Direct URL download failed for TikTok, falling back to yt-dlp: ${baseMsg}`);
                    } else {
                        logger.warn(`Direct URL download failed, falling back to yt-dlp: ${baseMsg}`);
                    }
                } else {
                    directDownloaded = true;
                }

                if (!directDownloaded) {
                    // Let the normal yt-dlp path handle this download
                } else {
                    // Check if we need to transcode (for SD quality on Instagram or VP9 codec compatibility)
                    let processedFile = tempFile;

                // If format_id is 'sd' and platform is Instagram, transcode to lower bitrate to differentiate from HD
                const isInstagram = detectPlatform(cleanUrl) === 'Instagram' || videoInfo.platform === 'Instagram';

                // Check if video uses VP9 codec (poor browser compatibility)
                let needsVP9Transcode = false;
                if (isInstagram && format_id !== 'audio') {
                    try {
                        const { stdout: probeOutput } = await execAsync(`ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 '${tempFile}'`, { timeout: 30000 });
                        const videoCodec = probeOutput.trim().toLowerCase();
                        if (videoCodec === 'vp9') {
                            needsVP9Transcode = true;
                            logger.info('Detected VP9 codec - will transcode to H.264 for better compatibility');
                        }
                    } catch (probeErr) {
                        logger.warn(`Failed to probe codec: ${probeErr.message}`);
                    }
                }

                if (format_id === 'sd' && isInstagram) {
                    logger.info('Transcoding to SD quality (720p, lower bitrate)...');
                    const sdFile = path.join(downloadsDir, `${downloadId}_sd.mp4`);

                    try {
                        // Use ffmpeg to transcode with WhatsApp-compatible settings (Baseline profile, CRF 30, 128k audio, 30fps, max 720p)
                        await execAsync(`ffmpeg -i '${tempFile}' -c:v libx264 -profile:v baseline -level 3.1 -crf 30 -preset faster -maxrate 1000k -bufsize 2000k -r 30 -vf "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2" -c:a aac -b:a 128k -profile:a aac_low -movflags +faststart -y '${sdFile}'`, { timeout: 900000 }); // 15 minutes

                        // Replace with transcoded version
                        fs.unlinkSync(tempFile);
                        processedFile = sdFile;
                        logger.info('SD transcoding completed');
                    } catch (transcodeErr) {
                        logger.warn(`SD transcoding failed, using original: ${transcodeErr.message}`);
                        // Continue with original file if transcoding fails
                    }
                }
                // Transcode VP9 to H.264 for HD videos (better browser compatibility)
                else if (needsVP9Transcode && format_id !== 'sd') {
                    logger.info('Transcoding VP9 to H.264 for better compatibility...');
                    const h264File = path.join(downloadsDir, `${downloadId}_h264.mp4`);

                    try {
                        // Transcode VP9 to H.264 with WhatsApp-compatible settings (Baseline profile, CRF 30, 128k audio, 30fps)
                        await execAsync(`ffmpeg -i '${tempFile}' -c:v libx264 -profile:v baseline -level 3.1 -crf 30 -preset faster -maxrate 1200k -bufsize 2400k -r 30 -vf "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2" -c:a aac -b:a 128k -profile:a aac_low -movflags +faststart -y '${h264File}'`, { timeout: 900000 }); // 15 minutes

                        // Replace with transcoded version
                        fs.unlinkSync(tempFile);
                        processedFile = h264File;
                        logger.info('VP9 to H.264 transcoding completed');
                    } catch (transcodeErr) {
                        logger.warn(`VP9 transcoding failed, using original: ${transcodeErr.message}`);
                        // Continue with original file if transcoding fails
                    }
                }
                // If format_id is 'audio', extract just audio
                else if (format_id === 'audio') {
                    logger.info('Extracting audio only...');
                    const audioFile = path.join(downloadsDir, `${downloadId}_audio.mp3`);

                    try {
                        // Extract audio as MP3
                        await execAsync(`ffmpeg -i '${tempFile}' -q:a 0 -map a -y '${audioFile}'`, { timeout: 900000 }); // 15 minutes

                        // Replace with audio version
                        fs.unlinkSync(tempFile);
                        processedFile = audioFile;
                        logger.info('Audio extraction completed');
                    } catch (audioErr) {
                        logger.warn(`Audio extraction failed, using original: ${audioErr.message}`);
                        // Continue with original file if extraction fails
                    }
                }

                    // Determine final extension based on processed file
                    const processedExt = path.extname(processedFile);
                    const finalFileName = format_id === 'audio' ? `${sanitizedTitle}.mp3` : `${sanitizedTitle}${processedExt}`;
                    let finalFilePath = path.join(downloadsDir, finalFileName);
                    let counter = 1;
                    while (fs.existsSync(finalFilePath)) {
                        const baseName = format_id === 'audio' ? sanitizedTitle : sanitizedTitle;
                        finalFilePath = path.join(downloadsDir, `${baseName}_${counter}${processedExt}`);
                        counter++;
                    }

                    fs.renameSync(processedFile, finalFilePath);

                    const fileStats = fs.statSync(finalFilePath);
                    if (fileStats.size > MAX_DOWNLOAD_SIZE_BYTES) {
                        fs.unlinkSync(finalFilePath);
                        throw new Error(`File size exceeds ${MAX_DOWNLOAD_SIZE_MB}MB limit`);
                    }
                    const finalName = path.basename(finalFilePath);
                    const platform = detectedPlatform;

                    await checkAndAlertIfNoAudio({
                        url: cleanUrl,
                        platform,
                        filename: finalName,
                        downloadId,
                        filePath: finalFilePath,
                        quality,
                        formatId: format_id
                    });

                    res.json({
                        success: true,
                        downloadId,
                        filename: finalName,
                        size: formatFileSize(fileStats.size),
                        size_bytes: fileStats.size,
                        downloadUrl: `/api/download/${downloadId}/${encodeURIComponent(finalName)}`,
                        platform: platform,
                        expires: new Date(Date.now() + 3600000).toISOString()
                    });

                    // Track stats in Redis
                    stats.trackDownload(platform.toLowerCase(), fileStats.size).catch(err => {
                        logger.warn('Failed to track stats:', err.message);
                    });

                    // Cleanup after 1 hour
                    setTimeout(() => {
                        try {
                            if (fs.existsSync(finalFilePath)) {
                                fs.unlinkSync(finalFilePath);
                            }
                        } catch (cleanupError) {
                            logger.error('Cleanup error:', cleanupError);
                        }
                    }, 3600000);

                    logger.info(`Direct URL download successful: ${finalName} (${formatFileSize(fileStats.size)})`);
                    return;
                }

            } catch (directDownloadErr) {
                // Clean up any partial files
                try {
                    if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
                } catch {}
                throw new Error(`Direct URL download failed: ${directDownloadErr.message}`);
            }
        }

        // Special handling for Reddit videos (use direct URLs and ffmpeg merge - NO watermark for speed)
        if (videoInfo.platform === 'Reddit' && videoInfo.reddit_video_url) {
            logger.info(`Downloading Reddit video with ffmpeg merge (no watermark for speed)...`);

            const videoFile = path.join(downloadsDir, `${downloadId}_video.mp4`);
            const audioFile = path.join(downloadsDir, `${downloadId}_audio.mp4`);
            const outputFile = path.join(downloadsDir, `${downloadId}.mp4`);

            try {
                // Download video stream
                await execAsync(`curl -L --max-filesize ${MAX_DOWNLOAD_SIZE_BYTES} -o "${videoFile}" "${videoInfo.reddit_video_url}"`, { timeout: 600000 }); // 10 minutes

                // Try to download audio stream (may not exist for all videos)
                try {
                    await execAsync(`curl -L --max-filesize ${MAX_DOWNLOAD_SIZE_BYTES} -o "${audioFile}" "${videoInfo.reddit_audio_url}"`, { timeout: 600000 }); // 10 minutes

                    // Merge video and audio with ffmpeg (NO re-encoding for speed - just copy streams)
                    await execAsync(`ffmpeg -i "${videoFile}" -i "${audioFile}" -c:v copy -c:a aac "${outputFile}"`, { timeout: 600000 }); // 10 minutes

                    // Clean up temp files
                    fs.unlinkSync(videoFile);
                    fs.unlinkSync(audioFile);
                } catch (audioErr) {
                    // No audio stream, just copy the video file directly
                    logger.warn('Audio stream not available, using video only');
                    fs.renameSync(videoFile, outputFile);
                }

                // Rename with sanitized title
                const finalFileName = `${sanitizedTitle}.mp4`;
                let finalFilePath = path.join(downloadsDir, finalFileName);
                let counter = 1;
                while (fs.existsSync(finalFilePath)) {
                    finalFilePath = path.join(downloadsDir, `${sanitizedTitle}_${counter}.mp4`);
                    counter++;
                }

                fs.renameSync(outputFile, finalFilePath);

                const fileStats = fs.statSync(finalFilePath);
                if (fileStats.size > MAX_DOWNLOAD_SIZE_BYTES) {
                    fs.unlinkSync(finalFilePath);
                    throw new Error(`File size exceeds ${MAX_DOWNLOAD_SIZE_MB}MB limit`);
                }
                const finalName = path.basename(finalFilePath);

                await checkAndAlertIfNoAudio({
                    url: cleanUrl,
                    platform: 'Reddit',
                    filename: finalName,
                    downloadId,
                    filePath: finalFilePath,
                    quality,
                    formatId: format_id
                });

                res.json({
                    success: true,
                    downloadId,
                    filename: finalName,
                    size: formatFileSize(fileStats.size),
                    size_bytes: fileStats.size,
                    downloadUrl: `/api/download/${downloadId}/${encodeURIComponent(finalName)}`,
                    platform: 'Reddit',
                    expires: new Date(Date.now() + 3600000).toISOString()
                });

                // Track stats in Redis
                stats.trackDownload('reddit', fileStats.size).catch(err => {
                    logger.warn('Failed to track stats:', err.message);
                });

                // Cleanup after 1 hour
                setTimeout(() => {
                    try {
                        if (fs.existsSync(finalFilePath)) {
                            fs.unlinkSync(finalFilePath);
                        }
                    } catch (cleanupError) {
                        logger.error('Cleanup error:', cleanupError);
                    }
                }, 3600000);

                logger.info(`Reddit download successful: ${finalName} (${formatFileSize(fileStats.size)})`);
                return;

            } catch (redditDownloadErr) {
                // Clean up any partial files
                [videoFile, audioFile, outputFile].forEach(file => {
                    try {
                        if (fs.existsSync(file)) fs.unlinkSync(file);
                    } catch {}
                });
                throw new Error(`Reddit download failed: ${redditDownloadErr.message}`);
            }
        }

        // For non-Reddit platforms, use yt-dlp WITHOUT watermark for maximum speed
        let command;
        const isBilibili = cleanUrl.includes('bilibili.com');
        const isInstagramUrl = cleanUrl.includes('instagram.com');
        const authArgs = getYtDlpAuthArgs(cleanUrl);
        const ytdlpPrefix = `yt-dlp --force-ipv4 --impersonate chrome --max-filesize ${MAX_DOWNLOAD_SIZE_MB}M`;
        const ytdlpBase = authArgs ? `${ytdlpPrefix} ${authArgs}` : ytdlpPrefix;

        // Fallback or normal handling
        if (quality === 'Audio Only') {
            command = `${ytdlpBase} -f "bestaudio" --extract-audio --audio-format mp3 --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
        } else if (format_id) {
            // Instagram videos come pre-merged, use simple format selector
            if (isInstagramUrl) {
                command = `${ytdlpBase} -f "best" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
            } else {
                // When a specific format is selected, merge it with best audio (NO watermark)
                command = `${ytdlpBase} -f "${format_id}+bestaudio/best" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
            }
        } else if (quality && quality.endsWith('p')) {
            const height = parseInt(quality.replace('p', ''));
            if (height > 0 && height <= 2160) {
                // Instagram and Bilibili require simple format handling
                if (isInstagramUrl || isBilibili) {
                    command = `${ytdlpBase} -f "bestvideo+bestaudio/best" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
                } else {
                    // Download exact quality or best available below it (NO watermark)
                    command = `${ytdlpBase} -f "bestvideo[height=${height}][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=${height}]+bestaudio/bestvideo[height<=${height}][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=${height}]+bestaudio/best[height<=${height}]" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
                }
            } else {
                // Instagram and Bilibili require simple format handling
                if (isInstagramUrl || isBilibili) {
                    command = `${ytdlpBase} -f "bestvideo+bestaudio/best" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
                } else {
                    command = `${ytdlpBase} -f "bestvideo[height=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=720]+bestaudio/bestvideo[height<=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=720]+bestaudio/best[height<=720]" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
                }
            }
        } else {
            // Default: download best quality - Instagram and Bilibili require simple format handling
            if (isInstagramUrl || isBilibili) {
                command = `${ytdlpBase} -f "bestvideo+bestaudio/best" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
            } else {
                command = `${ytdlpBase} -f "bestvideo[height=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=720]+bestaudio/bestvideo[height<=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=720]+bestaudio/best[height<=720]" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
            }
        }

        logger.info(`Download started for IP ${req.ip}: ${cleanUrl.substring(0, 50)}... (ID: ${downloadId})`);

        // Execute with real-time progress tracking
        const { stdout, stderr } = await executeYtDlpWithProgress(command, downloadId);

        if (stderr) {
            logger.warn(`Download stderr: ${stderr}`);
        }

        // Find downloaded file
        const files = fs.readdirSync(downloadsDir);
        let downloadedFile = files.find(file => file.includes(downloadId) && !file.includes('_temp'));

        if (!downloadedFile) {
            // Check for .part files or similar
            const partFiles = files.filter(file => file.endsWith('.part') || file.endsWith('.tmp'));
            if (partFiles.length > 0) {
                logger.warn(`Found partial files: ${partFiles.join(', ')}`);
                // Wait a bit more for slow downloads
                await new Promise(resolve => setTimeout(resolve, 5000));
                const updatedFiles = fs.readdirSync(downloadsDir);
                downloadedFile = updatedFiles.find(file => file.includes(downloadId));
            }

            if (!downloadedFile) {
                throw new Error('Downloaded file not found - check server logs');
            }
        }

        const filePath = path.join(downloadsDir, downloadedFile);

        // Rename file with sanitized title
        const fileExt = path.extname(downloadedFile);
        const newFileName = `${sanitizedTitle}${fileExt}`;
        const newFilePath = path.join(downloadsDir, newFileName);

        // Ensure unique filename if file already exists
        let finalFileName = newFileName;
        let finalFilePath = newFilePath;
        let counter = 1;
        while (fs.existsSync(finalFilePath)) {
            finalFileName = `${sanitizedTitle}_${counter}${fileExt}`;
            finalFilePath = path.join(downloadsDir, finalFileName);
            counter++;
        }

        // Rename the file
        fs.renameSync(filePath, finalFilePath);

        // Validate file
        if (!fs.existsSync(finalFilePath)) {
            throw new Error('File path does not exist after download');
        }

        // VP9 detection and transcoding for WhatsApp compatibility (for synchronous yt-dlp downloads)
        const isInstagramSync = detectPlatform(cleanUrl) === 'Instagram' || videoInfo.platform === 'Instagram';
        if (isInstagramSync && format_id !== 'audio' && fileExt === '.mp4') {
            try {
                const { stdout: probeOutput } = await execAsync(`ffprobe -v error -select_streams v:0 -show_entries stream=codec_name -of default=noprint_wrappers=1:nokey=1 '${finalFilePath}'`, { timeout: 30000 });
                const videoCodec = probeOutput.trim().toLowerCase();
                if (videoCodec === 'vp9') {
                    logger.info('Detected VP9 codec in synchronous yt-dlp download - transcoding to H.264 for WhatsApp compatibility');
                    const h264File = path.join(downloadsDir, `${downloadId}_h264.mp4`);
                    const transcodingMarker = `${finalFilePath}.transcoding`;

                    try {
                        // Create transcoding marker to prevent file from being served during transcoding
                        fs.writeFileSync(transcodingMarker, Date.now().toString());

                        // Transcode VP9 to H.264 with WhatsApp-compatible settings (Baseline profile, CRF 30, 128k audio, 30fps)
                        await execAsync(`ffmpeg -i '${finalFilePath}' -c:v libx264 -profile:v baseline -level 3.1 -crf 30 -preset faster -maxrate 1200k -bufsize 2400k -r 30 -vf "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2" -c:a aac -b:a 128k -profile:a aac_low -movflags +faststart -y '${h264File}'`, { timeout: 900000 }); // 15 minutes

                        // Replace with transcoded version
                        fs.unlinkSync(finalFilePath);
                        fs.renameSync(h264File, finalFilePath);
                        alreadyTranscodedToH264 = true;  // Mark that transcode was done
                        logger.info('VP9 to H.264 transcoding completed for synchronous yt-dlp download');

                        // Remove transcoding marker - file is now safe to serve
                        try { fs.unlinkSync(transcodingMarker); } catch {}
                    } catch (transcodeErr) {
                        logger.warn(`VP9 transcoding failed for synchronous download, using original: ${transcodeErr.message}`);
                        try { if (fs.existsSync(h264File)) fs.unlinkSync(h264File); } catch {}
                        try { if (fs.existsSync(transcodingMarker)) fs.unlinkSync(transcodingMarker); } catch {}
                        // Continue with original file if transcoding fails
                    }
                }
            } catch (probeErr) {
                logger.warn(`Failed to probe codec for synchronous download: ${probeErr.message}`);
            }
        }

        // Apply quality-specific processing for Instagram and other platforms
        const isInstagram = detectPlatform(cleanUrl) === 'Instagram' || videoInfo.platform === 'Instagram';

        // Compress ALL videos from ALL platforms to ensure h264+aac and reduce file size
        // SKIP if Instagram VP9 was already transcoded to H.264 to prevent double compression
        if (format_id !== 'audio' && fileExt === '.mp4' && !alreadyTranscodedToH264) {
            try {
                logger.info(`Compressing ${detectedPlatform} video to h264+aac...`);
                const compressedTempFile = path.join(downloadsDir, `${downloadId}_compressed_temp.mp4`);

                // Get original file size for comparison
                const originalStats = fs.statSync(finalFilePath);
                const originalSizeMB = (originalStats.size / (1024 * 1024)).toFixed(2);

                try {
                    // Compress with WhatsApp-compatible settings (CRF 31 for small files, 128k audio, 30fps, max 1920x1080, Baseline profile)
                    // Convert ANY codec (av1, vp9, h265, etc.) to h264+aac for maximum compatibility
                    await execAsync(`ffmpeg -i '${finalFilePath}' -c:v libx264 -profile:v baseline -level 3.1 -crf 31 -preset veryfast -maxrate 1100k -bufsize 2200k -r 30 -vf "scale='min(1920,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2" -c:a aac -b:a 128k -profile:a aac_low -movflags +faststart -y '${compressedTempFile}'`, { timeout: 900000 }); // 15 minutes

                    // Check compressed file size
                    const compressedStats = fs.statSync(compressedTempFile);
                    const compressedSizeMB = (compressedStats.size / (1024 * 1024)).toFixed(2);
                    const reduction = ((1 - compressedStats.size / originalStats.size) * 100).toFixed(1);

                    // Replace original with compressed version
                    fs.unlinkSync(finalFilePath);
                    fs.renameSync(compressedTempFile, finalFilePath);
                    logger.info(`${detectedPlatform} video compressed: ${originalSizeMB}MB → ${compressedSizeMB}MB (${reduction}% reduction) [h264+aac]`);
                } catch (compressErr) {
                    logger.warn(`${detectedPlatform} compression failed, using original: ${compressErr.message}`);
                    // Clean up temp file if it exists
                    if (fs.existsSync(compressedTempFile)) {
                        fs.unlinkSync(compressedTempFile);
                    }
                }
            } catch (err) {
                logger.warn(`${detectedPlatform} compression error: ${err.message}`);
            }
        }

        if (isInstagram && format_id === 'audio') {
            logger.info('Extracting audio only for Instagram...');
            const audioFilePath = path.join(downloadsDir, `${downloadId}_audio.mp3`);
            const audioFinalPath = finalFilePath.replace(/\.[^.]+$/, '.mp3');

            try {
                // Extract audio as MP3
                await execAsync(`ffmpeg -i '${finalFilePath}' -q:a 0 -map a -y '${audioFilePath}'`, { timeout: 900000 }); // 15 minutes

                // Replace original with audio-only version
                fs.unlinkSync(finalFilePath);
                fs.renameSync(audioFilePath, audioFinalPath);
                // Update finalFilePath to point to the new audio file
                finalFilePath = audioFinalPath;
                finalFileName = path.basename(audioFinalPath);
                logger.info('Audio extraction completed successfully');
            } catch (audioErr) {
                logger.warn(`Audio extraction failed, keeping original: ${audioErr.message}`);
                // Continue with original if extraction fails
                if (fs.existsSync(audioFilePath)) {
                    fs.unlinkSync(audioFilePath);
                }
            }
        }

        const fileStats = fs.statSync(finalFilePath);
        if (fileStats.size === 0) {
            fs.unlinkSync(finalFilePath);
            throw new Error('Downloaded empty file');
        }
        if (fileStats.size > MAX_DOWNLOAD_SIZE_BYTES) {
            fs.unlinkSync(finalFilePath);
            throw new Error(`File size exceeds ${MAX_DOWNLOAD_SIZE_MB}MB limit`);
        }

        // Validate extension
        const ext = path.extname(finalFileName).toLowerCase();
        const allowedExts = ['.mp4', '.webm', '.mkv', '.mp3', '.m4a', '.wav', '.jpg', '.jpeg', '.png', '.webp'];
        if (!allowedExts.includes(ext)) {
            fs.unlinkSync(finalFilePath);
            throw new Error(`Invalid file extension: ${ext}`);
        }

        // Ensure progress polling only sees "completed" once the file is truly ready.
        const entry = getOrCreateDownload(downloadId);
        entry.status = 'completed';
        entry.progress = 100;
        entry.filename = finalFileName;
        entry.error = null;
        broadcastProgress(downloadId, 100, 'completed');

        const platform = detectedPlatform;
        await checkAndAlertIfNoAudio({
            url: cleanUrl,
            platform,
            filename: finalFileName,
            downloadId,
            filePath: finalFilePath,
            quality,
            formatId: format_id
        });

        const response = {
            success: true,
            downloadId,
            filename: finalFileName,
            size: formatFileSize(fileStats.size),
            size_bytes: fileStats.size,
            downloadUrl: `/api/download/${downloadId}/${encodeURIComponent(finalFileName)}`,
            platform: platform,
            expires: new Date(Date.now() + 3600000).toISOString() // 1 hour
        };

        res.json(response);

        // Track stats in Redis
        stats.trackDownload(platform.toLowerCase(), fileStats.size).catch(err => {
            logger.warn('Failed to track stats:', err.message);
        });

        // Enhanced cleanup
        const cleanupTime = Date.now() + 3600000; // 1 hour
        const cleanupMarker = `${finalFilePath}.cleanup_${downloadId}`;
        fs.writeFileSync(cleanupMarker, cleanupTime.toString());

        setTimeout(() => {
            try {
                if (fs.existsSync(finalFilePath)) {
                    fs.unlinkSync(finalFilePath);
                }
                if (fs.existsSync(cleanupMarker)) {
                    fs.unlinkSync(cleanupMarker);
                }
                logger.info(`Auto-cleanup completed: ${finalFileName}`);
            } catch (cleanupError) {
                logger.error('Cleanup error:', cleanupError);
            }
        }, 3600000);

        logger.info(`Download successful for IP ${req.ip}: ${finalFileName} (${formatFileSize(fileStats.size)})`);
        
    } catch (error) {
        logger.error(`Download error for IP ${req.ip}:`, error);

        // Cleanup partial files - only if downloadId is defined
        let partialFiles = [];
        try {
            if (downloadId) {
                partialFiles = fs.readdirSync(downloadsDir).filter(f =>
                    f.includes(downloadId) && (f.endsWith('.part') || f.endsWith('.tmp') || f.endsWith('.ytdl'))
                );
                partialFiles.forEach(file => {
                    try {
                        fs.unlinkSync(path.join(downloadsDir, file));
                    } catch {}
                });
            }
        } catch (cleanupError) {
            logger.warn('Cleanup error during download failure:', cleanupError);
        }

        // Return user-friendly error messages
        const errorMsg = error.message.toLowerCase();
        let userFriendlyMessage = error.message;
        let statusCode = 500;

        if (isFileSizeLimitError(errorMsg)) {
            userFriendlyMessage = `Video is too large. Maximum allowed file size is ${MAX_DOWNLOAD_SIZE_MB}MB.`;
            statusCode = 400;
        } else if (errorMsg.includes('unable to extract webpage video data')) {
            userFriendlyMessage = 'TikTok blocked this request from the server IP. Please try again later.';
            statusCode = 502;
        } else if (errorMsg.includes('direct url download failed')) {
            userFriendlyMessage = 'Failed to download video from source. The video may be temporarily unavailable or blocked.';
        } else if (errorMsg.includes('timeout') || errorMsg.includes('econnrefused')) {
            userFriendlyMessage = 'Download took too long or connection was lost. Please try again.';
        } else if (errorMsg.includes('no such file') || errorMsg.includes('enoent')) {
            userFriendlyMessage = 'Video file not found after download. Please try again.';
        } else if (errorMsg.includes('disk quota') || errorMsg.includes('no space')) {
            userFriendlyMessage = 'Server storage is full. Please try again later.';
        } else if (errorMsg.includes('permission denied')) {
            userFriendlyMessage = 'Server encountered a permission error. Please contact support.';
        }

        res.status(statusCode).json({
            error: userFriendlyMessage
        });
    }
});

// Secure file serving

// Serve thumbnails
app.get('/api/thumbnail/:filename', (req, res) => {
    const { filename } = req.params;
    const filepath = path.join(__dirname, 'downloads', 'thumbnails', filename);

    // Security check
    if (!filename || filename.includes('..') || filename.length > 100) {
        return res.status(400).json({ error: 'Invalid filename' });
    }

    if (!fs.existsSync(filepath)) {
        return res.status(404).json({ error: 'Thumbnail not found' });
    }

    const ext = path.extname(filename).toLowerCase();
    const mimeTypes = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.webp': 'image/webp'
    };

    const mimeType = mimeTypes[ext] || 'image/jpeg';

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Disposition', 'inline');

    const fileStream = fs.createReadStream(filepath);
    fileStream.on('error', (err) => {
        logger.error(`Error serving thumbnail: ${err.message}`);
        res.status(500).json({ error: 'Failed to serve thumbnail' });
    });
    fileStream.pipe(res);

    logger.info(`Thumbnail served: ${filename}`);
});

app.get('/api/download/:downloadId/:filename', (req, res) => {
    const { downloadId, filename } = req.params;
    let decodedFilename;
    try {
        decodedFilename = decodeURIComponent(filename);
    } catch (e) {
        // If decoding fails, use the filename as-is
        decodedFilename = filename;
    }
    const filePath = path.join(downloadsDir, decodedFilename);

    // Security checks
    if (!filename || filename.length > 500) {
        return res.status(400).json({ error: 'Invalid filename' });
    }

    // Check if file is currently being transcoded (for Instagram VP9->H.264)
    const transcodingMarker = `${filePath}.transcoding`;
    if (fs.existsSync(transcodingMarker)) {
        logger.warn(`File is still being transcoded: ${decodedFilename} for IP ${req.ip}`);
        return res.status(425).json({ error: 'Video is still being processed. Please wait a moment and try again.' });
    }

    if (!fs.existsSync(filePath)) {
        logger.warn(`File not found: ${filePath} for IP ${req.ip}`);
        return res.status(404).json({ error: 'File not found' });
    }
    
    // Check if file is too old (older than 1 hour)
    const stats = fs.statSync(filePath);
    if (Date.now() - stats.mtime.getTime() > 3600000) {
        fs.unlinkSync(filePath);
        return res.status(410).json({ error: 'File expired and removed' });
    }
    
    // Validate file type
    const ext = path.extname(decodedFilename).toLowerCase();
    const allowedMimeTypes = {
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.mkv': 'video/x-matroska',
        '.mp3': 'audio/mpeg',
        '.m4a': 'audio/mp4',
        '.wav': 'audio/wav',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.webp': 'image/webp'
    };
    
    const mimeType = allowedMimeTypes[ext];
    if (!mimeType) {
        logger.warn(`Blocked suspicious file type: ${ext}`);
        return res.status(415).json({ error: 'Unsupported file type' });
    }
    
    // Set headers
    res.setHeader('Content-Type', mimeType);
    // RFC 5987 encoding for non-ASCII characters in filename
    const encodedFilename = encodeURIComponent(decodedFilename);
    res.setHeader('Content-Disposition', `attachment; filename="${decodedFilename.replace(/[^\x20-\x7E]/g, '_')}"; filename*=UTF-8''${encodedFilename}`);
    res.setHeader('Content-Length', stats.size.toString());
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Connection', 'keep-alive');

    // Set socket timeout to prevent hanging (5 minutes)
    req.socket.setTimeout(300000);

    // Support range requests for better download performance
    let fileStream;
    const range = req.headers.range;

    if (range) {
        const parts = range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : stats.size - 1;
        const chunksize = (end - start) + 1;

        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${stats.size}`);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Content-Length', chunksize);

        // Larger buffer (4MB) to reduce I/O and handle backpressure better
        fileStream = fs.createReadStream(filePath, { start, end, highWaterMark: 4 * 1024 * 1024 });
    } else {
        res.setHeader('Accept-Ranges', 'bytes');

        // Larger buffer (4MB) for better streaming performance
        fileStream = fs.createReadStream(filePath, { highWaterMark: 4 * 1024 * 1024 });
    }
    
    // Handle socket/connection errors
    req.on('error', (err) => {
        logger.error(`Request error during download: ${err.message}`);
        fileStream.destroy();
    });

    req.on('aborted', () => {
        logger.info(`Download aborted by client: ${decodedFilename}`);
        fileStream.destroy();
    });

    req.socket.on('timeout', () => {
        logger.warn(`Socket timeout for ${decodedFilename}`);
        fileStream.destroy();
        if (!res.headersSent) {
            res.status(408).json({ error: 'Request timeout' });
        }
    });

    fileStream.on('error', (err) => {
        logger.error('File stream error:', err);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to stream file' });
        }
    });

    fileStream.on('end', () => {
        logger.info(`File served successfully: ${decodedFilename} to IP ${req.ip}`);
    });

    // Pipe the stream to response
    fileStream.pipe(res);

    // Cleanup on error
    res.on('finish', () => {
        if (res.statusCode >= 400) {
            try {
                fs.unlinkSync(filePath);
            } catch {}
        }
    });
});

// Enhanced error handling
app.use((error, req, res, next) => {
    logger.error('Unhandled error:', {
        error: error.message,
        stack: error.stack,
        url: req.url,
        ip: req.ip,
        method: req.method
    });
    
    if (res.headersSent) {
        return next(error);
    }
    
    res.status(500).json({
        error: 'Internal server error',
        message: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
    });
});

// Serve static HTML pages with no caching
const noCacheHeaders = (res) => {
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
};

app.get('/', (req, res) => {
    noCacheHeaders(res);
    res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/youtube-downloader.html', (req, res) => {
    noCacheHeaders(res);
    res.sendFile(path.join(__dirname, 'youtube-downloader.html'));
});

app.get('/facebook-downloader.html', (req, res) => {
    noCacheHeaders(res);
    res.sendFile(path.join(__dirname, 'facebook-downloader.html'));
});

app.get('/instagram-downloader.html', (req, res) => {
    noCacheHeaders(res);
    res.sendFile(path.join(__dirname, 'instagram-downloader.html'));
});

app.get('/tiktok-downloader.html', (req, res) => {
    noCacheHeaders(res);
    res.redirect(301, '/index.html');
});

app.get(/^\/articles\/tiktok-[a-z0-9-]+\.html$/i, (req, res) => {
    noCacheHeaders(res);
    res.redirect(301, '/articles.html');
});

app.get('/twitter-downloader.html', (req, res) => {
    noCacheHeaders(res);
    res.sendFile(path.join(__dirname, 'twitter-downloader.html'));
});

app.get('/reddit-downloader.html', (req, res) => {
    noCacheHeaders(res);
    res.sendFile(path.join(__dirname, 'reddit-downloader.html'));
});

app.get('/linkedin-downloader.html', (req, res) => {
    noCacheHeaders(res);
    res.sendFile(path.join(__dirname, 'linkedin-downloader.html'));
});

// Stats endpoint with bot protection
app.get('/stats', async (req, res) => {
    // Bot protection - check user agent
    const userAgent = req.get('user-agent') || '';
    const botPatterns = ['bot', 'crawler', 'spider', 'scraper', 'curl', 'wget', 'googlebot', 'bingbot', 'slurp', 'duckduckbot'];
    const isBot = botPatterns.some(pattern => userAgent.toLowerCase().includes(pattern));

    if (isBot) {
        // Block bots with 403 Forbidden
        logger.warn(`Bot detected (${userAgent}) attempting to access /stats`);
        return res.status(403).json({ error: 'Access denied' });
    }

    // Serve the stats HTML page with no-cache headers
    noCacheHeaders(res);
    res.set('X-Robots-Tag', 'noindex, nofollow, nosnippet, noarchive');
    res.sendFile(path.join(__dirname, 'stats.html'));
});

// Monitor Dashboard (admin only - add authentication in production)
app.get('/monitor-dashboard', (req, res) => {
    noCacheHeaders(res);
    res.sendFile(path.join(__dirname, 'monitor-dashboard.html'));
});

// API endpoint for stats data (with bot protection)
app.get('/api/stats', async (req, res) => {
    // Bot protection
    const userAgent = req.get('user-agent') || '';
    const botPatterns = ['bot', 'crawler', 'spider', 'scraper', 'curl', 'wget', 'googlebot', 'bingbot', 'slurp', 'duckduckbot'];
    const isBot = botPatterns.some(pattern => userAgent.toLowerCase().includes(pattern));

    if (isBot) {
        logger.warn(`Bot detected (${userAgent}) attempting to access /api/stats`);
        return res.status(403).json({ error: 'Access denied' });
    }

    try {
        const statsData = await stats.getStats();
        res.json(statsData);
    } catch (error) {
        logger.error('Error retrieving stats:', error);
        res.status(500).json({ error: 'Failed to retrieve stats' });
    }
});

// Redirect /home to homepage
app.get('/home', (req, res) => {
    res.redirect(301, '/');
});

app.get('/home/', (req, res) => {
    res.redirect(301, '/');
});

// Serve static files (app.js, etc.)
app.use(express.static(__dirname));

// 404 handler
app.use('*', (req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// Graceful shutdown
process.on('SIGTERM', () => {
    logger.info('SIGTERM received, shutting down gracefully');
    server.close(() => {
        logger.info('Process terminated');
    });
});

// Initialize proxy manager
proxyManager.initProxyManager().then(() => {
    logger.info('Proxy manager initialized');
});

// Start server
const server = app.listen(PORT, () => {
    logger.info(`🚀 Video Downloader Server running on port ${PORT}`);
    logger.info(`📱 Frontend: http://localhost:${PORT}`);
    logger.info(`🔧 API: http://localhost:${PORT}/api/health`);
    logger.info(`📋 Setup: pip install --upgrade yt-dlp`);
    logger.info(`⚠️  Requires Python 3.6+ and yt-dlp`);
    
    if (process.env.NODE_ENV !== 'production') {
        logger.info(`🔍 Check setup: http://localhost:${PORT}/api/check-setup`);
    }
});

