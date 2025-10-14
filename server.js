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

// Trust proxy for rate limiting behind reverse proxy (nginx/apache)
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

// Cleanup old files on startup (older than 2 hours)
function cleanupOldFiles() {
    try {
        const files = fs.readdirSync(downloadsDir);
        const now = Date.now();
        files.forEach(file => {
            const filePath = path.join(downloadsDir, file);
            const stats = fs.statSync(filePath);
            // Skip directories
            if (stats.isDirectory()) return;
            if (now - stats.mtime.getTime() > 2 * 60 * 60 * 1000) { // 2 hours
                fs.unlinkSync(filePath);
                logger.info(`Cleaned up old file: ${file}`);
            }
        });
    } catch (error) {
        logger.error('Error during cleanup:', error);
    }
}
cleanupOldFiles();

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

// Enhanced rate limiting aligned with client-side (10 downloads per hour)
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
    max: 10, // Match client-side limit of 10 downloads per hour
    message: { error: 'Downloads are rate limited to prevent abuse.' },
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        logger.warn(`Download limit exceeded for IP: ${req.ip}`);
        res.status(429).json({ error: 'Download limit reached (10 per hour). Please try again after 1 hour.' });
    }
});

app.use('/api', apiLimiter);
app.use('/api/video/download', downloadLimiter);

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

// Helper function to extract video info with validation
async function getVideoInfo(url) {
    const validation = validateUrl(url);
    if (!validation.valid) {
        throw new Error(validation.error);
    }

    try {
        // Clean URL - remove any extra whitespace or duplicates
        const cleanUrl = url.trim().replace(/\s+/g, '');

        // For Reddit, use JSON API (no auth required)
        const hostname = new URL(cleanUrl).hostname.toLowerCase();
        if (hostname.includes('reddit.com')) {
            return await getRedditVideoInfo(cleanUrl);
        }

        // For other platforms, use yt-dlp
        const command = `yt-dlp --dump-json --no-playlist --restrict-filenames --write-subs --write-thumbnail "${cleanUrl}"`;

        const { stdout, stderr } = await execAsync(command, { timeout: 90000 });

        if (stderr) {
            logger.warn(`yt-dlp stderr for ${url}: ${stderr}`);
        }

        const lines = stdout.trim().split('\n');
        const jsonLine = lines.find(line => line.trim().startsWith('{'));
        if (!jsonLine) {
            throw new Error('No JSON output from yt-dlp');
        }

        const info = JSON.parse(jsonLine);

        const thumbnailUrl = info.thumbnail || (info.thumbnails && info.thumbnails[0] ? info.thumbnails[0].url : null);

        // Download thumbnail locally for better loading
        const localThumbnail = await downloadThumbnail(thumbnailUrl, info.id);

        const result = {
            title: info.title || 'Unknown Title',
            duration: info.duration ? formatDuration(info.duration) : 'Unknown',
            thumbnail: localThumbnail || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="120"%3E%3Crect fill="%23667eea" width="200" height="120"/%3E%3Ctext fill="white" font-size="16" x="50%25" y="50%25" dominant-baseline="middle" text-anchor="middle"%3ENo Preview%3C/text%3E%3C/svg%3E',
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
    } catch (error) {
        logger.error(`Video info extraction failed for ${url}:`, error);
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



// Helper function to download and save thumbnail locally
async function downloadThumbnail(thumbnailUrl, videoId) {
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

        // Generate unique filename
        const hash = crypto.createHash('md5').update(videoId + thumbnailUrl).digest('hex');
        const ext = thumbnailUrl.match(/\.(jpg|jpeg|png|webp)/i)?.[1] || 'jpg';
        const filename = `${hash}.${ext}`;
        const filepath = path.join(thumbnailsDir, filename);

        // Check if already downloaded
        if (fs.existsSync(filepath)) {
            return `/api/thumbnail/${filename}`;
        }

        // Download thumbnail
        const response = await fetch(thumbnailUrl, {
            timeout: 10000,
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            }
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const buffer = await response.buffer();
        fs.writeFileSync(filepath, buffer);

        // Set cleanup timer (delete after 1 hour)
        setTimeout(() => {
            try {
                if (fs.existsSync(filepath)) {
                    fs.unlinkSync(filepath);
                }
            } catch (err) {
                // Ignore cleanup errors
            }
        }, 3600000);

        return `/api/thumbnail/${filename}`;
    } catch (error) {
        logger.warn(`Thumbnail download failed: ${error.message}`);
        return null;
    }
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

// Enhanced format extraction
function extractFormats(formats) {
    if (!formats || formats.length === 0) {
        return [
            { quality: 'HD Video', format: 'MP4', size: '', format_id: 'best' },
            { quality: 'SD Video', format: 'MP4', size: '', format_id: 'worst' },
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

    // SD Video (480p or lower)
    const sdFormat = videoFormats
        .filter(f => f.height <= 480 && f.height >= 240)
        .sort((a, b) => b.height - a.height)[0];

    if (sdFormat) {
        result.push({
            quality: 'SD Video',
            format: (sdFormat.ext || 'MP4').toUpperCase(),
            format_id: sdFormat.format_id,
            height: sdFormat.height
        });
    } else {
        // Fallback
        result.push({
            quality: 'SD Video',
            format: 'MP4',
            size: '',
            format_id: 'worst'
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

// Helper function to sanitize filename
function sanitizeFilename(filename) {
    return filename
        .replace(/[<>:"/\\|?*\x00-\x1F#]/g, '') // Remove invalid characters including #
        .replace(/\s+/g, '_') // Replace spaces with underscores
        .replace(/\.+/g, '.') // Replace multiple dots with single dot
        .substring(0, 200); // Limit length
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
        if (quality && !['Audio Only', 'Best Available', 'HD Video', 'SD Video'].includes(quality) && !/^\d+p$/.test(quality) && !/^(HD|Medium|Low)\s*\(/.test(quality)) {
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

        // Special handling for Reddit videos (use direct URLs and ffmpeg merge)
        if (videoInfo.platform === 'Reddit' && videoInfo.reddit_video_url) {
            logger.info(`Downloading Reddit video with ffmpeg merge...`);

            const videoFile = path.join(downloadsDir, `${downloadId}_video.mp4`);
            const audioFile = path.join(downloadsDir, `${downloadId}_audio.mp4`);
            const outputFile = path.join(downloadsDir, `${downloadId}.mp4`);

            try {
                // Download video stream
                await execAsync(`curl -L -o "${videoFile}" "${videoInfo.reddit_video_url}"`, { timeout: 300000 });

                // Try to download audio stream (may not exist for all videos)
                try {
                    await execAsync(`curl -L -o "${audioFile}" "${videoInfo.reddit_audio_url}"`, { timeout: 300000 });

                    // Merge video and audio with ffmpeg
                    await execAsync(`ffmpeg -i "${videoFile}" -i "${audioFile}" -c:v copy -c:a aac "${outputFile}"`, { timeout: 300000 });

                    // Clean up temp files
                    fs.unlinkSync(videoFile);
                    fs.unlinkSync(audioFile);
                } catch (audioErr) {
                    // No audio stream, just use video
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

                const stats = fs.statSync(finalFilePath);
                const finalName = path.basename(finalFilePath);

                res.json({
                    success: true,
                    downloadId,
                    filename: finalName,
                    size: formatFileSize(stats.size),
                    size_bytes: stats.size,
                    downloadUrl: `/api/download/${downloadId}/${encodeURIComponent(finalName)}`,
                    platform: 'Reddit',
                    expires: new Date(Date.now() + 3600000).toISOString()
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

                logger.info(`Reddit download successful: ${finalName} (${formatFileSize(stats.size)})`);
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

        // For non-Reddit platforms, use yt-dlp
        let command;
        if (quality === 'Audio Only') {
            command = `yt-dlp -f "bestaudio" --extract-audio --audio-format mp3 --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
        } else if (format_id) {
            // When a specific format is selected, merge it with best audio
            command = `yt-dlp -f "${format_id}+bestaudio/best" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --recode-video mp4 --postprocessor-args "ffmpeg:-c:v libx264 -c:a aac -movflags +faststart" --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
        } else if (quality && quality.endsWith('p')) {
            const height = parseInt(quality.replace('p', ''));
            if (height > 0 && height <= 2160) {
                // Download exact quality or best available below it
                command = `yt-dlp -f "bestvideo[height=${height}][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=${height}]+bestaudio/bestvideo[height<=${height}][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=${height}]+bestaudio/best[height<=${height}]" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --recode-video mp4 --postprocessor-args "ffmpeg:-c:v libx264 -c:a aac -movflags +faststart" --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
            } else {
                command = `yt-dlp -f "bestvideo[height=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=720]+bestaudio/bestvideo[height<=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=720]+bestaudio/best[height<=720]" --concurrent-fragments 4 --buffer-size 64K --http-chunk-size 10M --recode-video mp4 --postprocessor-args "ffmpeg:-c:v libx264 -c:a aac -movflags +faststart" --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
            }
        } else {
            command = `yt-dlp -f "bestvideo[height=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height=720]+bestaudio/bestvideo[height<=720][vcodec^=avc]+bestaudio[acodec^=mp4a]/bestvideo[height<=720]+bestaudio/best[height<=720]" --recode-video mp4 --postprocessor-args "ffmpeg:-c:v libx264 -c:a aac -movflags +faststart" --no-playlist --restrict-filenames --no-post-overwrites -o "${downloadsDir}/${downloadId}.%(ext)s" "${cleanUrl}"`;
        }

        logger.info(`Download started for IP ${req.ip}: ${cleanUrl.substring(0, 50)}... (ID: ${downloadId})`);

        const { stdout, stderr } = await execAsync(command, {
            timeout: 600000, // 10 minutes
            maxBuffer: 1024 * 1024 * 50 // 50MB buffer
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
    res.setHeader('Cache-Control', 'public, max-age=3600');

    const fileStream = fs.createReadStream(filepath);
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
        '.wav': 'audio/wav'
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

        fileStream = fs.createReadStream(filePath, { start, end, highWaterMark: 1024 * 1024 }); // 1MB buffer // Range request
    } else {
        res.setHeader('Accept-Ranges', 'bytes');

        // Stream file with larger buffer for better performance
        fileStream = fs.createReadStream(filePath, { highWaterMark: 1024 * 1024 }); // 1MB buffer
    }
    
    fileStream.on('error', (err) => {
        logger.error('File stream error:', err);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Failed to stream file' });
        }
    });
    
    fileStream.on('end', () => {
        logger.info(`File served successfully: ${decodedFilename} to IP ${req.ip}`);
        // Optional: delete after serving (but keep for 1 hour as per policy)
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