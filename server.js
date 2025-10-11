const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const util = require('util');
const winston = require('winston'); // Add for better logging
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const execAsync = util.promisify(exec);

// Trust proxy - Fix X-Forwarded-For header errors (CRITICAL for security behind nginx)
app.set('trust proxy', 1);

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

// Create thumbnails directory
const thumbnailsDir = path.join(__dirname, 'thumbnails');
if (!fs.existsSync(thumbnailsDir)) {
    fs.mkdirSync(thumbnailsDir, { recursive: true });
}

// Track active downloads - Maps filename to last access time
const activeDownloads = new Map();

// Update last access time when file is being downloaded
function markFileAsActive(filename) {
    activeDownloads.set(filename, Date.now());
    logger.info(`Marked file as active: ${filename}`);
}

// Remove file from active tracking when connection ends
function markFileAsInactive(filename) {
    activeDownloads.delete(filename);
    logger.info(`Marked file as inactive: ${filename}`);
}

// Check if file is currently being downloaded
function isFileActive(filename) {
    return activeDownloads.has(filename);
}

// Smart cleanup function - removes files older than 3 hours, but protects active downloads
function smartCleanup() {
    try {
        const now = Date.now();
        const THREE_HOURS = 3 * 60 * 60 * 1000; // 3 hours in milliseconds

        // Cleanup old video files in downloads directory
        const downloadFiles = fs.readdirSync(downloadsDir);
        let cleanedVideos = 0;
        let skippedActive = 0;

        downloadFiles.forEach(file => {
            const filePath = path.join(downloadsDir, file);

            // Skip cleanup marker files
            if (file.includes('.cleanup_')) {
                return;
            }

            try {
                const stats = fs.statSync(filePath);
                const fileAge = now - stats.mtime.getTime();

                // Check if file is older than 3 hours
                if (fileAge > THREE_HOURS) {
                    // Check if file is currently being downloaded
                    if (isFileActive(file)) {
                        logger.info(`Skipping cleanup for active download: ${file} (age: ${Math.round(fileAge / 60000)} minutes)`);
                        skippedActive++;
                    } else {
                        // Safe to delete
                        fs.unlinkSync(filePath);
                        logger.info(`Cleaned up old video: ${file} (age: ${Math.round(fileAge / 60000)} minutes)`);
                        cleanedVideos++;
                    }
                }
            } catch (err) {
                logger.warn(`Error checking file ${file}:`, err.message);
            }
        });

        // Cleanup old thumbnails (older than 3 hours)
        const thumbnailFiles = fs.readdirSync(thumbnailsDir);
        let cleanedThumbnails = 0;

        thumbnailFiles.forEach(file => {
            const filePath = path.join(thumbnailsDir, file);

            try {
                const stats = fs.statSync(filePath);
                const fileAge = now - stats.mtime.getTime();

                if (fileAge > THREE_HOURS) {
                    fs.unlinkSync(filePath);
                    logger.info(`Cleaned up old thumbnail: ${file} (age: ${Math.round(fileAge / 60000)} minutes)`);
                    cleanedThumbnails++;
                }
            } catch (err) {
                logger.warn(`Error checking thumbnail ${file}:`, err.message);
            }
        });

        if (cleanedVideos > 0 || cleanedThumbnails > 0 || skippedActive > 0) {
            logger.info(`Cleanup summary: ${cleanedVideos} videos removed, ${cleanedThumbnails} thumbnails removed, ${skippedActive} active downloads protected`);
        }

    } catch (error) {
        logger.error('Error during smart cleanup:', error);
    }
}

// Run cleanup on startup
smartCleanup();

// Run cleanup every 30 minutes
setInterval(smartCleanup, 30 * 60 * 1000);

// Enhanced security middleware with comprehensive protection
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com'],
            scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https://unpkg.com', 'https://cdnjs.cloudflare.com', 'https://cdn.jsdelivr.net', 'https://analytics.savevideos.pk', 'https://pagead2.googlesyndication.com'],
            imgSrc: ["'self'", 'data:', 'https:', 'http:'],
            connectSrc: ["'self'", 'https:', 'https://analytics.savevideos.pk'],
            frameSrc: ["'none'"],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
            formAction: ["'self'"],
            frameAncestors: ["'none'"]
        },
    },
    hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true
    },
    noSniff: true,
    xssFilter: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hidePoweredBy: true,
    dnsPrefetchControl: { allow: false },
    permittedCrossDomainPolicies: false
}));

// CORS configuration - Allow only from same origin in production
app.use(cors({
    origin: process.env.NODE_ENV === 'production' ?
        ['https://savevideos.pk', 'https://www.savevideos.pk', 'https://analytics.savevideos.pk'] :
        true,
    credentials: true,
    maxAge: 86400, // 24 hours
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// Body parser with strict limits and protection
app.use(express.json({
    limit: '1mb', // Reduced from 10mb for better security
    strict: true,
    verify: (req, res, buf) => {
        // Prevent XXE attacks and billion laughs
        const str = buf.toString();
        if (str.includes('<!DOCTYPE') || str.includes('<!ENTITY')) {
            throw new Error('XML entities not allowed');
        }
    }
}));
app.use(express.urlencoded({
    extended: true,
    limit: '1mb',
    parameterLimit: 100 // Prevent parameter pollution
}));

// Enhanced rate limiting
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 50, // Reduced for production
    message: { error: 'Too many requests from this IP, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        logger.warn(`Rate limit exceeded for IP: ${req.ip}`);
        res.status(429).json({ error: 'Too many requests. Please wait 15 minutes.' });
    }
});

const downloadLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute per download
    max: 1, // One download per minute per IP
    message: { error: 'Downloads are rate limited to prevent abuse.' },
    skip: (req) => req.path !== '/api/video/download' // Apply only to downloads
});

app.use('/api', apiLimiter);
app.use('/api/video/download', downloadLimiter);

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: 'Too many requests from this IP, please try again later.'
});
app.use('/api', limiter);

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

// Additional security middleware
// Block suspicious user agents and bots
app.use((req, res, next) => {
    const userAgent = req.get('user-agent') || '';
    const suspiciousPatterns = [
        'sqlmap', 'nikto', 'nmap', 'masscan', 'nessus',
        'acunetix', 'burp', 'w3af', 'dirbuster', 'metasploit'
    ];

    if (suspiciousPatterns.some(pattern => userAgent.toLowerCase().includes(pattern))) {
        logger.warn(`Blocked suspicious user agent: ${userAgent} from IP: ${req.ip}`);
        return res.status(403).json({ error: 'Access denied' });
    }
    next();
});

// Prevent path traversal attacks
app.use((req, res, next) => {
    const urlPath = req.path;
    if (urlPath.includes('../') || urlPath.includes('..\\') || urlPath.includes('%2e%2e')) {
        logger.warn(`Path traversal attempt detected: ${urlPath} from IP: ${req.ip}`);
        return res.status(403).json({ error: 'Invalid path' });
    }
    next();
});

// Block access to sensitive files and directories
app.use((req, res, next) => {
    const blockedPaths = [
        '/downloads',
        '/node_modules',
        '/.env',
        '/.git',
        '/package.json',
        '/server.js',
        '/error.log',
        '/combined.log'
    ];

    if (blockedPaths.some(blocked => req.path.startsWith(blocked))) {
        logger.warn(`Blocked access to sensitive path: ${req.path} from IP: ${req.ip}`);
        return res.status(403).json({ error: 'Access forbidden' });
    }
    next();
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

// Enhanced URL validation with command injection protection
function validateUrl(url) {
    try {
        // First parse the URL to validate it
        const parsed = new URL(url);

        // Protocol validation
        if (!['http:', 'https:'].includes(parsed.protocol)) {
            return { valid: false, error: 'URL must be HTTP or HTTPS' };
        }

        // Prevent command injection - check for dangerous characters OUTSIDE of query parameters
        // Dangerous chars that could break out of quotes: backtick, $() command substitution, newlines
        const veryDangerousChars = ['`', '$(', '\n', '\r', '${'];
        if (veryDangerousChars.some(char => url.includes(char))) {
            return { valid: false, error: 'URL contains invalid characters' };
        }

        // Check for shell metacharacters in the URL path/hostname (not in query string)
        // Query strings can have &, =, etc. which are safe when URL is in quotes
        const urlWithoutQuery = `${parsed.protocol}//${parsed.hostname}${parsed.pathname}`;
        const shellMetaInPath = ['|', ';', '(', ')', '{', '}', '<', '>'];
        if (shellMetaInPath.some(char => urlWithoutQuery.includes(char))) {
            return { valid: false, error: 'URL path contains invalid characters' };
        }

        // Block internal/private IPs (SSRF protection)
        const hostname = parsed.hostname.toLowerCase();
        if (hostname.includes('localhost') ||
            hostname === '127.0.0.1' ||
            hostname.startsWith('192.168.') ||
            hostname.startsWith('10.') ||
            hostname.startsWith('172.16.') ||
            hostname === '0.0.0.0' ||
            hostname.includes('::1')) {
            return { valid: false, error: 'Internal/private URLs not allowed' };
        }

        // Length validation
        if (url.length > 2000) {
            return { valid: false, error: 'URL too long' };
        }

        // XSS protection
        if (url.toLowerCase().includes('<script') || url.toLowerCase().includes('javascript:')) {
            return { valid: false, error: 'Potentially malicious URL' };
        }

        return { valid: true };
    } catch {
        return { valid: false, error: 'Invalid URL format' };
    }
}

// Helper function to fetch YouTube video info via RapidAPI yt-api
async function getYouTubeVideoInfoViaAPI(url) {
    try {
        // Extract video ID from YouTube URL
        const videoId = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]+)/)?.[1];
        if (!videoId) {
            throw new Error('Invalid YouTube URL - could not extract video ID');
        }

        logger.info(`Fetching YouTube video via RapidAPI: ${videoId}`);

        // Use yt-api.p.rapidapi.com
        const https = require('https');

        return new Promise((resolve, reject) => {
            const options = {
                method: 'GET',
                hostname: 'yt-api.p.rapidapi.com',
                port: null,
                path: `/dl?id=${videoId}`,
                headers: {
                    'x-rapidapi-key': process.env.RAPIDAPI_KEY || 'YOUR_RAPIDAPI_KEY',
                    'x-rapidapi-host': 'yt-api.p.rapidapi.com'
                },
                timeout: 30000
            };

            const req = https.request(options, function (res) {
                const chunks = [];

                res.on('data', function (chunk) {
                    chunks.push(chunk);
                });

                res.on('end', function () {
                    const body = Buffer.concat(chunks);
                    const data = JSON.parse(body.toString());

                    if (data.status !== 'OK') {
                        return reject(new Error(data.message || 'Failed to fetch YouTube video'));
                    }

                    // Transform RapidAPI response to our format
                    const formats = [];

                    // Add combined format (video+audio in one file)
                    if (data.formats && data.formats.length > 0) {
                        data.formats.forEach(format => {
                            formats.push({
                                quality: format.qualityLabel || 'Unknown',
                                format: 'MP4',
                                size: '',
                                format_id: `rapidapi_${format.itag}`,
                                height: format.height,
                                fps: format.fps || 30,
                                direct_url: format.url,
                                has_direct_url: true
                            });
                        });
                    }

                    // Add adaptive formats (separate video and audio)
                    if (data.adaptiveFormats && data.adaptiveFormats.length > 0) {
                        data.adaptiveFormats.forEach(format => {
                            if (format.mimeType && format.mimeType.startsWith('video')) {
                                formats.push({
                                    quality: format.qualityLabel || 'Unknown',
                                    format: format.mimeType.includes('mp4') ? 'MP4' : 'WEBM',
                                    size: '',
                                    format_id: `rapidapi_adaptive_${format.itag}`,
                                    height: format.height,
                                    fps: format.fps || 30,
                                    direct_url: format.url,
                                    has_direct_url: true
                                });
                            }
                        });
                    }

                    // Find best thumbnail
                    const thumbnail = data.thumbnail && data.thumbnail.length > 0
                        ? data.thumbnail[data.thumbnail.length - 1].url
                        : null;

                    const result = {
                        title: data.title || 'Unknown Title',
                        duration: formatDuration(parseInt(data.lengthSeconds) || 0),
                        thumbnail: thumbnail || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23FF0000" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3EYouTube Video%3C/text%3E%3C/svg%3E',
                        uploader: data.channelTitle || 'Unknown',
                        view_count: parseInt(data.viewCount) || 0,
                        formats: formats.slice(0, 15), // Limit to 15 formats
                        platform: 'YouTube',
                        id: videoId,
                        upload_date: data.publishDate || data.uploadDate,
                        extracted_at: new Date().toISOString(),
                        via_api: true // Mark that this was fetched via API
                    };

                    logger.info(`YouTube video fetched via RapidAPI: ${result.title.substring(0, 50)}...`);
                    resolve(result);
                });
            });

            req.on('error', function (err) {
                logger.error('RapidAPI request error:', err);
                reject(err);
            });

            req.on('timeout', function () {
                req.destroy();
                reject(new Error('RapidAPI request timeout'));
            });

            req.end();
        });
    } catch (error) {
        logger.error(`YouTube RapidAPI extraction failed for ${url}:`, error);
        throw error;
    }
}

// Helper function to extract video info with validation
async function getVideoInfo(url) {
    const validation = validateUrl(url);
    if (!validation.valid) {
        throw new Error(validation.error);
    }

    try {
        // Detect platform
        const platform = detectPlatform(url);

        // YouTube extraction now handled by client-side (client-extractors.js)
        // RapidAPI disabled - using client-side innertube API instead
        // if (platform === 'YouTube') {
        //     try {
        //         return await getYouTubeVideoInfoViaAPI(url);
        //     } catch (apiError) {
        //         logger.warn(`RapidAPI failed for YouTube, falling back to yt-dlp: ${apiError.message}`);
        //         // Continue to yt-dlp fallback below
        //     }
        // }

        // Use Reddit API directly for Reddit URLs
        if (platform === 'Reddit') {
            return await getRedditVideoInfo(url);
        }

        // Use Facebook-specific handler for Facebook URLs
        if (platform === 'Facebook') {
            try {
                return await getFacebookVideoInfo(url);
            } catch (fbError) {
                logger.warn(`Facebook extraction failed, falling back to yt-dlp: ${fbError.message}`);
                // Continue to yt-dlp fallback below
            }
        }

        // Try multiple strategies with fallback
        let info = null;
        let lastError = null;

        // Strategy 1: iOS player client (best for avoiding bot detection)
        try {
            logger.info(`Trying iOS player client for: ${url}`);
            const command1 = `yt-dlp --dump-json --no-playlist --restrict-filenames --write-subs --write-thumbnail --extractor-args "youtube:player_client=ios,web;player_skip=webpage,configs" "${url}"`;
            const { stdout: stdout1, stderr: stderr1 } = await execAsync(command1, { timeout: 90000 });

            if (stderr1 && !stderr1.includes('WARNING')) {
                logger.warn(`iOS client stderr: ${stderr1}`);
            }

            const lines1 = stdout1.trim().split('\n');
            const jsonLine1 = lines1.find(line => line.trim().startsWith('{'));
            if (jsonLine1) {
                info = JSON.parse(jsonLine1);
                logger.info(`iOS client success for: ${url}`);
            }
        } catch (err) {
            lastError = err;
            logger.warn(`iOS client failed: ${err.message}`);
        }

        // Strategy 2: Android player client
        if (!info) {
            try {
                logger.info(`Trying Android player client for: ${url}`);
                const command2 = `yt-dlp --dump-json --no-playlist --restrict-filenames --write-subs --write-thumbnail --extractor-args "youtube:player_client=android,web" "${url}"`;
                const { stdout: stdout2, stderr: stderr2 } = await execAsync(command2, { timeout: 90000 });

                if (stderr2 && !stderr2.includes('WARNING')) {
                    logger.warn(`Android client stderr: ${stderr2}`);
                }

                const lines2 = stdout2.trim().split('\n');
                const jsonLine2 = lines2.find(line => line.trim().startsWith('{'));
                if (jsonLine2) {
                    info = JSON.parse(jsonLine2);
                    logger.info(`Android client success for: ${url}`);
                }
            } catch (err) {
                lastError = err;
                logger.warn(`Android client failed: ${err.message}`);
            }
        }

        // Strategy 3: Standard web client (original method)
        if (!info) {
            try {
                logger.info(`Trying standard web client for: ${url}`);
                const command3 = `yt-dlp --dump-json --no-playlist --restrict-filenames --write-subs --write-thumbnail "${url}"`;
                const { stdout: stdout3, stderr: stderr3 } = await execAsync(command3, { timeout: 90000 });

                if (stderr3 && !stderr3.includes('WARNING')) {
                    logger.warn(`Web client stderr: ${stderr3}`);
                }

                const lines3 = stdout3.trim().split('\n');
                const jsonLine3 = lines3.find(line => line.trim().startsWith('{'));
                if (jsonLine3) {
                    info = JSON.parse(jsonLine3);
                    logger.info(`Web client success for: ${url}`);
                }
            } catch (err) {
                lastError = err;
                logger.warn(`Web client failed: ${err.message}`);
            }
        }

        // Strategy 4: TV client (often bypasses restrictions)
        if (!info) {
            try {
                logger.info(`Trying TV client for: ${url}`);
                const command4 = `yt-dlp --dump-json --no-playlist --restrict-filenames --write-subs --write-thumbnail --extractor-args "youtube:player_client=tv" "${url}"`;
                const { stdout: stdout4, stderr: stderr4 } = await execAsync(command4, { timeout: 90000 });

                if (stderr4 && !stderr4.includes('WARNING')) {
                    logger.warn(`TV client stderr: ${stderr4}`);
                }

                const lines4 = stdout4.trim().split('\n');
                const jsonLine4 = lines4.find(line => line.trim().startsWith('{'));
                if (jsonLine4) {
                    info = JSON.parse(jsonLine4);
                    logger.info(`TV client success for: ${url}`);
                }
            } catch (err) {
                lastError = err;
                logger.warn(`TV client failed: ${err.message}`);
            }
        }

        // Strategy 5: MediaConnect client (final fallback)
        if (!info) {
            try {
                logger.info(`Trying MediaConnect client for: ${url}`);
                const command5 = `yt-dlp --dump-json --no-playlist --restrict-filenames --write-subs --write-thumbnail --extractor-args "youtube:player_client=mediaconnect" "${url}"`;
                const { stdout: stdout5, stderr: stderr5 } = await execAsync(command5, { timeout: 90000 });

                if (stderr5 && !stderr5.includes('WARNING')) {
                    logger.warn(`MediaConnect client stderr: ${stderr5}`);
                }

                const lines5 = stdout5.trim().split('\n');
                const jsonLine5 = lines5.find(line => line.trim().startsWith('{'));
                if (jsonLine5) {
                    info = JSON.parse(jsonLine5);
                    logger.info(`MediaConnect client success for: ${url}`);
                }
            } catch (err) {
                lastError = err;
                logger.warn(`MediaConnect client failed: ${err.message}`);
            }
        }

        // If all strategies failed, throw the last error
        if (!info) {
            throw lastError || new Error('All 5 extraction strategies failed');
        }

        const thumbnailUrl = info.thumbnail || (info.thumbnails && info.thumbnails[0] ? info.thumbnails[0].url : null);
        const fallbackThumbnail = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23667eea" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3ENo Preview%3C/text%3E%3C/svg%3E';

        // Try to download and save thumbnail locally
        let localThumbnail = null;
        if (thumbnailUrl && !thumbnailUrl.startsWith('data:')) {
            localThumbnail = await downloadThumbnail(thumbnailUrl, info.id);
        }

        // Use the platform detected earlier (line 496)
        const result = {
            title: info.title || 'Unknown Title',
            duration: info.duration ? formatDuration(info.duration) : 'Unknown',
            thumbnail: localThumbnail || thumbnailUrl || fallbackThumbnail,
            uploader: info.uploader || 'Unknown',
            view_count: info.view_count || 0,
            formats: extractFormats(info.formats || [], platform),
            platform: platform,
            id: info.id,
            upload_date: info.upload_date,
            extracted_at: new Date().toISOString()
        };

        logger.info(`Video info extracted: ${result.title.substring(0, 50)}... (${result.platform})`);
        return result;
    } catch (error) {
        logger.error(`Video info extraction failed for ${url}:`, error);

        // Provide platform-specific helpful error messages
        const errorMsg = error.message || '';
        const platform = detectPlatform(url);

        if (errorMsg.includes('Account authentication is required') || errorMsg.includes('Sign in to confirm') || errorMsg.includes('blocking our server')) {
            if (platform === 'Reddit') {
                throw new Error(`Reddit is currently unavailable. This happens because Reddit blocks server IPs to prevent scraping. Try these working platforms instead: YouTube, TikTok, Instagram, Facebook, or Twitter.`);
            } else if (platform === 'YouTube') {
                throw new Error(`This YouTube video is restricted by bot detection. Try a different video or use YouTube directly.`);
            } else {
                throw new Error(`${platform} requires authentication. This platform may not be fully supported.`);
            }
        }

        throw new Error(`Failed to extract video info: ${error.message}`);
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

// Helper function to detect platform
function detectPlatform(url) {
    const hostname = new URL(url).hostname.toLowerCase();
    if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) return 'YouTube';
    if (hostname.includes('instagram.com')) return 'Instagram';
    if (hostname.includes('facebook.com') || hostname.includes('fb.watch')) return 'Facebook';
    if (hostname.includes('tiktok.com')) return 'TikTok';
    if (hostname.includes('linkedin.com')) return 'LinkedIn';
    if (hostname.includes('reddit.com')) return 'Reddit';
    if (hostname.includes('twitter.com') || hostname.includes('x.com')) return 'Twitter/X';
    return 'Unknown';
}

// Helper function to download and save thumbnail
async function downloadThumbnail(thumbnailUrl, videoId) {
    try {
        // Skip data URIs
        if (!thumbnailUrl || thumbnailUrl.startsWith('data:')) {
            return null;
        }

        const response = await fetch(thumbnailUrl);
        if (!response.ok) {
            logger.warn(`Failed to fetch thumbnail: ${response.status}`);
            return null;
        }

        const buffer = await response.arrayBuffer();
        const ext = thumbnailUrl.match(/\.(jpg|jpeg|png|webp)/i)?.[0] || '.jpg';
        const filename = `${videoId}${ext}`;
        const filepath = path.join(thumbnailsDir, filename);

        fs.writeFileSync(filepath, Buffer.from(buffer));
        logger.info(`Thumbnail saved: ${filename}`);

        return `/api/thumbnail/${filename}`;
    } catch (error) {
        logger.error('Thumbnail download error:', error);
        return null;
    }
}

// Helper function to fetch Reddit video info via official API with multiple fallbacks
async function getRedditVideoInfo(url) {
    try {
        // Extract post ID from Reddit URL
        const match = url.match(/comments\/([a-z0-9]+)/i);
        if (!match) {
            throw new Error('Invalid Reddit URL format');
        }
        const postId = match[1];

        // Method 1: Try old.reddit.com JSON endpoint (most reliable)
        try {
            const oldRedditUrl = url.replace('www.reddit.com', 'old.reddit.com') + '.json';
            const response = await fetch(oldRedditUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                    'Accept': 'application/json, text/html, */*',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'Accept-Encoding': 'gzip, deflate, br',
                    'Referer': 'https://www.reddit.com/',
                    'Origin': 'https://www.reddit.com'
                }
            });

            if (response.ok) {
                const data = await response.json();
                const post = data?.[0]?.data?.children?.[0]?.data;

                if (post) {
                    const videoData = post.secure_media?.reddit_video || post.media?.reddit_video;

                    if (videoData) {
                        logger.info(`Reddit video found via old.reddit.com: ${post.title?.substring(0, 50)}...`);
                        return formatRedditResponse(post, videoData, postId);
                    }
                }
            }
        } catch (err) {
            logger.warn('Method 1 (old.reddit.com) failed:', err.message);
        }

        // Method 2: Try reddit.com JSON endpoint with .json suffix
        try {
            const jsonUrl = url.endsWith('.json') ? url : url + '.json';
            const response = await fetch(jsonUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                    'Accept': 'application/json',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'Referer': 'https://www.reddit.com/'
                }
            });

            if (response.ok) {
                const data = await response.json();
                const post = data?.[0]?.data?.children?.[0]?.data;

                if (post) {
                    const videoData = post.secure_media?.reddit_video || post.media?.reddit_video;

                    if (videoData) {
                        logger.info(`Reddit video found via reddit.com JSON: ${post.title?.substring(0, 50)}...`);
                        return formatRedditResponse(post, videoData, postId);
                    }
                }
            }
        } catch (err) {
            logger.warn('Method 2 (reddit.com .json) failed:', err.message);
        }

        // Method 3: Try official Reddit API with better headers
        try {
            const apiUrl = `https://api.reddit.com/api/info.json?id=t3_${postId}`;
            const response = await fetch(apiUrl, {
                headers: {
                    'User-Agent': 'Mozilla/5.0 (compatible; VideoDownloader/1.0; +https://savevideos.pk)',
                    'Accept': 'application/json',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'Accept-Encoding': 'gzip, deflate, br'
                }
            });

            if (response.ok) {
                const data = await response.json();
                const post = data?.data?.children?.[0]?.data;

                if (post) {
                    const videoData = post.secure_media?.reddit_video || post.media?.reddit_video;

                    if (videoData) {
                        logger.info(`Reddit video found via API: ${post.title?.substring(0, 50)}...`);
                        return formatRedditResponse(post, videoData, postId);
                    }
                }
            }
        } catch (err) {
            logger.warn('Method 3 (Reddit API) failed:', err.message);
        }

        // Method 4: Final fallback - Try yt-dlp (has built-in workarounds)
        try {
            logger.info('All Reddit API methods failed, trying yt-dlp as final fallback...');
            const command = `yt-dlp --dump-json --no-playlist --restrict-filenames "${url}"`;
            const { stdout, stderr } = await execAsync(command, { timeout: 90000 });

            if (stderr && !stderr.includes('WARNING')) {
                logger.warn(`yt-dlp Reddit stderr: ${stderr}`);
            }

            const lines = stdout.trim().split('\n');
            const jsonLine = lines.find(line => line.trim().startsWith('{'));
            if (!jsonLine) {
                throw new Error('No JSON output from yt-dlp');
            }

            const info = JSON.parse(jsonLine);

            logger.info(`Reddit video found via yt-dlp: ${info.title?.substring(0, 50)}...`);

            // Format yt-dlp response to match our format
            const result = {
                title: info.title || 'Reddit Video',
                duration: formatDuration(info.duration),
                thumbnail: info.thumbnail || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23FF4500" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3EReddit Video%3C/text%3E%3C/svg%3E',
                uploader: info.uploader || 'Unknown',
                view_count: info.view_count || 0,
                formats: extractFormats(info.formats || [], 'Reddit'),
                platform: 'Reddit',
                id: postId,
                upload_date: info.upload_date,
                extracted_at: new Date().toISOString()
            };

            return result;
        } catch (ytDlpErr) {
            logger.warn('Method 4 (yt-dlp) failed:', ytDlpErr.message);
        }

        // If all methods fail, throw error
        throw new Error('Reddit videos are temporarily unavailable. Reddit is blocking our server IP. Please try: YouTube, TikTok, Instagram, Facebook, or Twitter instead.');

    } catch (error) {
        logger.error(`Reddit video extraction failed for ${url}:`, error);
        throw error;
    }
}

// Helper function to format Reddit response
function formatRedditResponse(post, videoData, postId) {
    const thumbnailUrl = post.thumbnail && post.thumbnail.startsWith('http') ? post.thumbnail : null;
    const fallbackThumbnail = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23FF4500" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3EReddit Video%3C/text%3E%3C/svg%3E';

    // Try to download and save thumbnail locally
    let localThumbnail = null;
    if (thumbnailUrl) {
        downloadThumbnail(thumbnailUrl, postId).then(thumb => {
            localThumbnail = thumb;
        }).catch(() => {});
    }

    return {
        title: post.title || 'Reddit Video',
        duration: formatDuration(videoData.duration),
        thumbnail: localThumbnail || thumbnailUrl || fallbackThumbnail,
        uploader: post.author || 'Unknown',
        view_count: post.ups || 0,
        formats: [{
            quality: `${videoData.height}p`,
            format: 'MP4',
            size: '',
            format_id: 'reddit_video',
            height: videoData.height,
            fps: 30,
            video_url: videoData.fallback_url, // Keep for server-side download
            direct_url: videoData.fallback_url, // Add for client-side direct download
            has_direct_url: true, // Reddit always has direct URLs
            has_audio: videoData.has_audio
        }],
        platform: 'Reddit',
        id: postId,
        upload_date: new Date(post.created * 1000).toISOString().split('T')[0].replace(/-/g, ''),
        extracted_at: new Date().toISOString(),
        reddit_data: {
            subreddit: post.subreddit,
            permalink: `https://reddit.com${post.permalink}`
        }
    };
}

// Enhanced format extraction with direct URLs
function extractFormats(formats, platform = null) {
    if (!formats || formats.length === 0) {
        return [{ quality: 'Unknown', format: 'MP4', size: 'Unknown size', format_id: 'best' }];
    }

    const videoFormats = formats.filter(f =>
        f.vcodec !== 'none' &&
        ['mp4', 'webm', 'mkv', 'm4a'].includes(f.ext)
    );

    const audioFormats = formats.filter(f =>
        f.vcodec === 'none' && f.acodec !== 'none'
    );

    const result = [];

    // For Instagram and Facebook, disable direct download to force server-side audio merging
    const disableDirectDownload = platform === 'Instagram' || platform === 'Facebook';
    logger.info(`extractFormats: platform="${platform}", disableDirectDownload=${disableDirectDownload}`);

    // Get all unique heights/qualities available
    const availableHeights = [...new Set(videoFormats.map(f => f.height).filter(h => h))];
    availableHeights.sort((a, b) => b - a); // Sort descending

    // Add formats for each available quality with direct URLs
    availableHeights.forEach(height => {
        const format = videoFormats.find(f => f.height === height);
        if (format) {
            const quality = format.height >= 720 ? `${format.height}p` :
                           format.height >= 480 ? `${format.height}p` :
                           format.height >= 360 ? `${format.height}p` :
                           format.height >= 240 ? `${format.height}p` : `${format.height}p`;

            result.push({
                quality: quality,
                format: (format.ext || 'MP4').toUpperCase(),
                size: '',
                format_id: format.format_id,
                height: format.height,
                fps: format.fps || 30,
                direct_url: disableDirectDownload ? null : (format.url || null), // Disable for Instagram
                has_direct_url: disableDirectDownload ? false : !!format.url // Force server download for Instagram
            });
        }
    });

    // For platforms like LinkedIn that don't provide height info, add formats by bitrate
    if (result.length === 0 && videoFormats.length > 0) {
        videoFormats
            .filter(f => f.format_id && f.ext === 'mp4')
            .sort((a, b) => (b.tbr || 0) - (a.tbr || 0))
            .slice(0, 5)
            .forEach((format, index) => {
                const tbr = format.tbr || 0;
                const quality = tbr > 400 ? 'HD' : tbr > 250 ? 'Medium' : 'Low';
                result.push({
                    quality: `${quality} (${Math.round(tbr)}kbps)`,
                    format: (format.ext || 'MP4').toUpperCase(),
                    size: '',
                    format_id: format.format_id,
                    height: null,
                    fps: format.fps || 30,
                    direct_url: disableDirectDownload ? null : (format.url || null),
                    has_direct_url: disableDirectDownload ? false : !!format.url
                });
            });
    }

    // Add best audio format
    if (audioFormats.length > 0) {
        const bestAudio = audioFormats.reduce((prev, curr) =>
            (curr.abr || 0) > (prev.abr || 0) ? curr : prev
        );
        result.push({
            quality: 'Audio Only',
            format: (bestAudio.ext || 'M4A').toUpperCase(),
            size: '',
            format_id: bestAudio.format_id,
            abr: bestAudio.abr || 'Unknown',
            direct_url: disableDirectDownload ? null : (bestAudio.url || null),
            has_direct_url: disableDirectDownload ? false : !!bestAudio.url
        });
    }

    // Add best overall format as fallback
    if (result.length === 0) {
        const best = formats.reduce((prev, curr) => {
            const prevScore = (prev.filesize_approx || 0) + (prev.height || 0) * 1000;
            const currScore = (curr.filesize_approx || 0) + (curr.height || 0) * 1000;
            return currScore > prevScore ? curr : prev;
        });
        result.push({
            quality: best.height ? `${best.height}p` : 'Best Available',
            format: (best.ext || 'MP4').toUpperCase(),
            size: '',
            format_id: best.format_id,
            direct_url: disableDirectDownload ? null : (best.url || null),
            has_direct_url: disableDirectDownload ? false : !!best.url
        });
    }
    
    // Limit to 15 formats to avoid overwhelming the UI
    return result.slice(0, 15);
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

// API Routes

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

// Get video information with validation
app.post('/api/video/info', async (req, res) => {
    try {
        const { url } = req.body;
        
        if (!url || typeof url !== 'string' || url.trim().length === 0) {
            return res.status(400).json({ error: 'Valid URL is required' });
        }
        
        const cleanUrl = url.trim();
        const validation = validateUrl(cleanUrl);
        if (!validation.valid) {
            return res.status(400).json({ error: validation.error });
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
        res.status(500).json({
            error: error.message,
            suggestion: 'Check URL validity and server setup'
        });
    }
});

// Helper function to sanitize filename - removes ALL unicode/emoji characters
function sanitizeFilename(filename) {
    return filename
        .normalize('NFD') // Decompose unicode characters
        .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
        .replace(/[^\x00-\x7F]/g, '') // Remove ALL non-ASCII characters (emojis, unicode)
        .replace(/[<>:"/\\|?*\x00-\x1F#]/g, '') // Remove invalid file characters
        .replace(/\s+/g, '_') // Replace spaces with underscores
        .replace(/\.+/g, '.') // Replace multiple dots with single dot
        .replace(/_+/g, '_') // Replace multiple underscores with single
        .replace(/^_+|_+$/g, '') // Trim underscores from start/end
        .substring(0, 200) // Limit length
        || 'video'; // Fallback if filename becomes empty
}

// Download video with enhanced validation and security
app.post('/api/video/download', async (req, res) => {
    let downloadId;
    try {
        const { url, format_id, quality } = req.body;

        if (!url || typeof url !== 'string' || url.trim().length === 0) {
            return res.status(400).json({ error: 'Valid URL is required' });
        }

        const cleanUrl = url.trim();
        const validation = validateUrl(cleanUrl);
        if (!validation.valid) {
            return res.status(400).json({ error: validation.error });
        }

        // Validate format_id
        if (format_id && (typeof format_id !== 'string' || format_id.length > 50 || !/^[a-zA-Z0-9._-]+$/.test(format_id))) {
            return res.status(400).json({ error: 'Invalid format ID' });
        }

        // Validate quality
        if (quality && !['Audio Only', 'Best Available'].includes(quality) && !/^\d+p$/.test(quality) && !/^(HD|Medium|Low)\s*\(/.test(quality)) {
            return res.status(400).json({ error: 'Invalid quality parameter' });
        }

        const ytDlpStatus = await checkYtDlp();
        if (!ytDlpStatus.installed) {
            return res.status(500).json({ error: 'yt-dlp not available' });
        }

        // Get video title first
        const videoInfo = await getVideoInfo(cleanUrl);
        const sanitizedTitle = sanitizeFilename(videoInfo.title);

        downloadId = uuidv4();

        // Check if Reddit - handle directly via video URL
        const platform = detectPlatform(cleanUrl);

        if (platform === 'Reddit' && videoInfo.formats && videoInfo.formats[0]?.video_url) {
            // Download Reddit video directly from fallback_url using curl (more reliable than yt-dlp for direct URLs)
            const redditVideoUrl = videoInfo.formats[0].video_url;
            const outputFile = path.join(downloadsDir, `${downloadId}.mp4`);

            logger.info(`Downloading Reddit video from: ${redditVideoUrl}`);

            // Use curl with proper headers to download the video (better success rate than yt-dlp)
            const curlCommand = process.platform === 'win32'
                ? `curl -L -H "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" -H "Referer: https://www.reddit.com/" -o "${outputFile}" "${redditVideoUrl}"`
                : `curl -L -H 'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' -H 'Referer: https://www.reddit.com/' -o "${outputFile}" "${redditVideoUrl}"`;

            try {
                const { stdout, stderr } = await execAsync(curlCommand, {
                    timeout: 600000,
                    maxBuffer: 1024 * 1024 * 10
                });

                if (stderr && !stderr.includes('progress')) {
                    logger.warn(`Reddit download stderr: ${stderr}`);
                }

                // Check if file was downloaded successfully
                if (!fs.existsSync(outputFile)) {
                    throw new Error('Reddit video download failed - file not created');
                }

                const tempStats = fs.statSync(outputFile);
                if (tempStats.size === 0) {
                    fs.unlinkSync(outputFile);
                    throw new Error('Reddit video download failed - empty file');
                }

                // Rename with proper title
                const finalFileName = `${sanitizedTitle}.mp4`;
                let finalFilePath = path.join(downloadsDir, finalFileName);
                let counter = 1;
                while (fs.existsSync(finalFilePath)) {
                    finalFilePath = path.join(downloadsDir, `${sanitizedTitle}_${counter}.mp4`);
                    counter++;
                }

                fs.renameSync(outputFile, finalFilePath);

                const stats = fs.statSync(finalFilePath);
                const response = {
                    success: true,
                    downloadId,
                    filename: path.basename(finalFilePath),
                    size: formatFileSize(stats.size),
                    size_bytes: stats.size,
                    downloadUrl: `/api/download/${downloadId}/${encodeURIComponent(path.basename(finalFilePath))}`,
                    platform: 'Reddit',
                    expires: new Date(Date.now() + 3600000).toISOString()
                };

                res.json(response);

                logger.info(`Reddit download successful: ${path.basename(finalFilePath)} (${formatFileSize(stats.size)})`);
                return;
            } catch (curlError) {
                logger.warn(`Curl download failed, falling back to yt-dlp: ${curlError.message}`);

                // Fallback to yt-dlp if curl fails
                const ytDlpCommand = `yt-dlp -o "${outputFile}" "${redditVideoUrl}"`;
                const { stdout, stderr } = await execAsync(ytDlpCommand, {
                    timeout: 600000,
                    maxBuffer: 1024 * 1024 * 10
                });

                if (stderr) {
                    logger.warn(`Reddit yt-dlp download stderr: ${stderr}`);
                }

                // Rename with proper title
                const finalFileName = `${sanitizedTitle}.mp4`;
                let finalFilePath = path.join(downloadsDir, finalFileName);
                let counter = 1;
                while (fs.existsSync(finalFilePath)) {
                    finalFilePath = path.join(downloadsDir, `${sanitizedTitle}_${counter}.mp4`);
                    counter++;
                }

                if (fs.existsSync(outputFile)) {
                    fs.renameSync(outputFile, finalFilePath);
                }

                const stats = fs.statSync(finalFilePath);
                const response = {
                    success: true,
                    downloadId,
                    filename: path.basename(finalFilePath),
                    size: formatFileSize(stats.size),
                    size_bytes: stats.size,
                    downloadUrl: `/api/download/${downloadId}/${encodeURIComponent(path.basename(finalFilePath))}`,
                    platform: 'Reddit',
                    expires: new Date(Date.now() + 3600000).toISOString()
                };

                res.json(response);

                logger.info(`Reddit download successful (via yt-dlp fallback): ${path.basename(finalFilePath)} (${formatFileSize(stats.size)})`);
                return;
            }
        }

        // For non-Reddit platforms, use yt-dlp with iOS player client (best bypass)
        const botBypassArgs = '--extractor-args "youtube:player_client=ios,web;player_skip=webpage,configs"';
        let command;

        // Special handling for Instagram and Facebook - always merge video+audio
        if (platform === 'Instagram' || platform === 'Facebook') {
            // Instagram/Facebook often have separate video/audio streams - force merging
            if (quality === 'Audio Only') {
                command = `yt-dlp -f "bestaudio" --extract-audio --audio-format mp3 --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
            } else {
                // For Instagram/Facebook, use best format with audio merged - ffmpeg will handle merging automatically
                command = `yt-dlp -f "bestvideo+bestaudio/best" --merge-output-format mp4 --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
            }
        } else if (quality === 'Audio Only') {
            command = `yt-dlp -f "bestaudio" --extract-audio --audio-format mp3 ${botBypassArgs} --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
        } else if (format_id) {
            // When a specific format is selected, merge it with best audio
            command = `yt-dlp -f "${format_id}+bestaudio/best" ${botBypassArgs} --recode-video mp4 --postprocessor-args "ffmpeg:-c:v libx264 -c:a aac -movflags +faststart" --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
        } else if (quality && quality.endsWith('p')) {
            const height = parseInt(quality.replace('p', ''));
            if (height > 0 && height <= 2160) {
                // Download exact quality or best available below it
                command = `yt-dlp -f "bestvideo[height=${height}][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=${height}]+bestaudio/bestvideo[height<=${height}][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=${height}]+bestaudio/best[height<=${height}]" ${botBypassArgs} --recode-video mp4 --postprocessor-args "ffmpeg:-c:v libx264 -c:a aac -movflags +faststart" --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
            } else {
                command = `yt-dlp -f "bestvideo[height=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=720]+bestaudio/bestvideo[height<=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=720]+bestaudio/best[height<=720]" ${botBypassArgs} --recode-video mp4 --postprocessor-args "ffmpeg:-c:v libx264 -c:a aac -movflags +faststart" --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
            }
        } else {
            command = `yt-dlp -f "bestvideo[height=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=720]+bestaudio/bestvideo[height<=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=720]+bestaudio/best[height<=720]" ${botBypassArgs} --recode-video mp4 --postprocessor-args "ffmpeg:-c:v libx264 -c:a aac -movflags +faststart" --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
        }

        logger.info(`Download started for IP ${req.ip}: ${cleanUrl.substring(0, 50)}... (ID: ${downloadId})`);

        const { stdout, stderr } = await execAsync(command, {
            timeout: 600000, // 10 minutes
            maxBuffer: 1024 * 1024 * 10 // 10MB buffer
        });

        if (stderr) {
            logger.warn(`Download stderr: ${stderr}`);
        }

        // Find downloaded file
        const files = fs.readdirSync(downloadsDir);
        let downloadedFile = files.find(file => file.includes(downloadId));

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

        const stats = fs.statSync(finalFilePath);
        if (stats.size === 0) {
            fs.unlinkSync(finalFilePath);
            throw new Error('Downloaded empty file');
        }

        // Validate extension
        const ext = path.extname(finalFileName).toLowerCase();
        const allowedExts = ['.mp4', '.webm', '.mkv', '.mp3', '.m4a', '.wav'];
        if (!allowedExts.includes(ext)) {
            fs.unlinkSync(finalFilePath);
            throw new Error(`Invalid file extension: ${ext}`);
        }

        const response = {
            success: true,
            downloadId,
            filename: finalFileName,
            size: formatFileSize(stats.size),
            size_bytes: stats.size,
            downloadUrl: `/api/download/${downloadId}/${encodeURIComponent(finalFileName)}`,
            platform: detectPlatform(cleanUrl),
            expires: new Date(Date.now() + 3600000).toISOString() // 1 hour
        };

        res.json(response);

        logger.info(`Download successful for IP ${req.ip}: ${finalFileName} (${formatFileSize(stats.size)})`);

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
        
        res.status(500).json({
            error: error.message,
            cleanup: partialFiles.length,
            suggestion: 'Try a different URL or check server resources'
        });
    }
});

// Secure file serving with active download tracking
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

    if (!fs.existsSync(filePath)) {
        logger.warn(`File not found: ${filePath} for IP ${req.ip}`);
        return res.status(404).json({ error: 'File not found' });
    }

    // Validate file type
    const ext = path.extname(decodedFilename).toLowerCase();
    const allowedMimeTypes = {
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.mkv': 'video/x-matroska',
        '.mp3': 'audio/mpeg',
        '.m4a': 'audio/mp4',
        '.wav': 'audio/wav'
    };

    const mimeType = allowedMimeTypes[ext];
    if (!mimeType) {
        logger.warn(`Blocked suspicious file type: ${ext}`);
        return res.status(415).json({ error: 'Unsupported file type' });
    }

    // Mark file as active (being downloaded)
    markFileAsActive(decodedFilename);
    logger.info(`Download started: ${decodedFilename} to IP ${req.ip}`);

    const stats = fs.statSync(filePath);

    // Set optimized headers for faster download
    res.setHeader('Content-Type', mimeType);
    // Clean filename - remove unicode/emoji
    const cleanFilename = decodedFilename
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\x00-\x7F]/g, '_')
        .replace(/[<>:"/\\|?*\x00-\x1F#]/g, '_');
    res.setHeader('Content-Disposition', `attachment; filename="${cleanFilename}"`);
    res.setHeader('Content-Length', stats.size.toString());
    res.setHeader('Accept-Ranges', 'bytes'); // Enable range requests for resume support
    res.setHeader('Cache-Control', 'public, max-age=10800'); // Allow caching for 3 hours
    res.setHeader('Connection', 'keep-alive');

    // Stream file with optimized buffer (256KB chunks for better speed)
    const fileStream = fs.createReadStream(filePath, { highWaterMark: 256 * 1024 });
    fileStream.pipe(res);

    fileStream.on('error', (err) => {
        logger.error('File stream error:', err);
        markFileAsInactive(decodedFilename);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to stream file' });
        }
    });

    fileStream.on('end', () => {
        logger.info(`File streamed successfully: ${decodedFilename} to IP ${req.ip}`);
    });

    // Mark file as inactive when connection closes (download finished or aborted)
    res.on('finish', () => {
        markFileAsInactive(decodedFilename);
        if (res.statusCode === 200) {
            logger.info(`Download completed successfully: ${decodedFilename} (${formatFileSize(stats.size)})`);
        }
    });

    // Handle client disconnect
    res.on('close', () => {
        if (!res.writableEnded) {
            logger.warn(`Download aborted by client: ${decodedFilename}`);
            markFileAsInactive(decodedFilename);
        }
    });
});

// Serve thumbnails
app.get('/api/thumbnail/:filename', (req, res) => {
    const { filename } = req.params;

    // Security: validate filename
    if (!filename || filename.length > 200 || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
        return res.status(400).json({ error: 'Invalid filename' });
    }

    const filePath = path.join(thumbnailsDir, filename);

    if (!fs.existsSync(filePath)) {
        logger.warn(`Thumbnail not found: ${filename}`);
        return res.status(404).json({ error: 'Thumbnail not found' });
    }

    // Validate file extension
    const ext = path.extname(filename).toLowerCase();
    const allowedExts = ['.jpg', '.jpeg', '.png', '.webp'];
    if (!allowedExts.includes(ext)) {
        logger.warn(`Invalid thumbnail extension: ${ext}`);
        return res.status(415).json({ error: 'Unsupported image type' });
    }

    // Set appropriate content type
    const mimeTypes = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.webp': 'image/webp'
    };

    const stats = fs.statSync(filePath);
    res.setHeader('Content-Type', mimeTypes[ext]);
    res.setHeader('Content-Length', stats.size.toString());
    res.setHeader('Cache-Control', 'public, max-age=86400'); // Cache for 24 hours
    res.setHeader('Accept-Ranges', 'bytes');

    // Stream the thumbnail
    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);

    fileStream.on('error', (err) => {
        logger.error('Thumbnail stream error:', err);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to serve thumbnail' });
        }
    });

    logger.info(`Thumbnail served: ${filename} to IP ${req.ip}`);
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

// YouTube and Facebook downloader pages are disabled
// app.get('/youtube-downloader.html', (req, res) => {
//     noCacheHeaders(res);
//     res.sendFile(path.join(__dirname, 'youtube-downloader.html'));
// });

// app.get('/facebook-downloader.html', (req, res) => {
//     noCacheHeaders(res);
//     res.sendFile(path.join(__dirname, 'facebook-downloader.html'));
// });

app.get('/instagram-downloader.html', (req, res) => {
    noCacheHeaders(res);
    res.sendFile(path.join(__dirname, 'instagram-downloader.html'));
});

app.get('/tiktok-downloader.html', (req, res) => {
    noCacheHeaders(res);
    res.sendFile(path.join(__dirname, 'tiktok-downloader.html'));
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

// Serve static files (app.js, etc.)
app.use(express.static(__dirname));

// 404 handler
app.use('*', (req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// Graceful shutdown
process.on('SIGTERM', () => {
    logger.info('SIGTERM received, shutting down gracefully');
    cleanupOldFiles();
    server.close(() => {
        logger.info('Process terminated');
    });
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